!include "LogicLib.nsh"
!include "FileFunc.nsh"
!include "MUI2.nsh"
!include "WinMessages.nsh"

; 广播 WM_SETTINGCHANGE，通知系统（包括已打开的 cmd/explorer/终端）刷新用户环境变量。
; 仅写注册表不广播时，新值只对新启动的进程生效，已打开的终端仍使用启动时的旧快照，
; 表现为"系统属性界面里能看到，但 cmd 里查不到/还是旧值"。
; flags 使用 SMTO_ABORTIFHUNG(0x0002)，避免无响应窗口拖满超时；timeout 缩短为 1000ms。
!macro BroadcastEnvChange
    Push $0
    System::Call 'user32::SendMessageTimeout(p ${HWND_BROADCAST}, i ${WM_SETTINGCHANGE}, p 0, t "Environment", i 0x0002, i 1000, *p .r0)'
    Pop $0
!macroend

Unicode true

Var /Global IS_INSTALLED
Var /Global IS_UPDATED
Var /Global INSTALL_PATH
Var /Global INSTALL_PATH_REG_KEY_NAME
Var /Global EXE_NAME
Var /Global KEEP_FOLDER
Var /Global DeleteOldEngine
Var /Global DeleteOldEngineLabel
Var /Global ENV_VAR_NAME

; 版本身份必须在打包期定死，以下 define 由 electron-builder 根据 packageScript/electron-builder.config.js
; 组装后以 -D 传给 makensis（installer 与 uninstaller 共用同一份）：
;   APP_ID           ← appId
;   PRODUCT_NAME     ← productName（显示名）
;   PRODUCT_FILENAME ← productFilename（实际 exe 名，等于 executableName 或净化后的 productName）
; 不要改用运行时 $EXEFILE 猜版本：安装包一旦被改名（例如 "Memfit AI-xxx.exe" 少了空格、下载站重命名成中文
; 或自定义文件名），猜测就会失败并静默回落到 Yakit，于是读到 HKCU\Software\Yakit\InstallPath，
; 在已装过 Yakit 的机器上回填 Yakit 的安装目录，安装时还会覆盖 Yakit 的注册表项与环境变量。
!if "${APP_ID}" S== "io.yaklang.enpritrace"  ; yakitEE
    !define EDITION_REG_KEY_NAME "EnpriTrace_InstallPath"
    !define EDITION_ENV_VAR_NAME "ENPRITRACE_HOME"
!else if "${APP_ID}" S== "io.yaklang.enpritraceagent"  ; yakitSE
    !define EDITION_REG_KEY_NAME "EnpriTraceAgent_InstallPath"
    !define EDITION_ENV_VAR_NAME "ENPRITRACEAGENT_HOME"
!else if "${APP_ID}" S== "io.yaklang.irify"  ; irify
    !define EDITION_REG_KEY_NAME "IRify_InstallPath"
    !define EDITION_ENV_VAR_NAME "IRIFY_HOME"
!else if "${APP_ID}" S== "io.yaklang.irifyee"  ; irifyEE
    !define EDITION_REG_KEY_NAME "IRifyEnpriTrace_InstallPath"
    !define EDITION_ENV_VAR_NAME "IRIFYENPRITRACE_HOME"
!else if "${APP_ID}" S== "io.yaklang.memfit"  ; memfit
    !define EDITION_REG_KEY_NAME "MemfitAI_InstallPath"
    !define EDITION_ENV_VAR_NAME "MEMFITAI_HOME"
!else if "${APP_ID}" S== "io.yaklang.yakit"  ; yakit
    !define EDITION_REG_KEY_NAME "InstallPath"
    !define EDITION_ENV_VAR_NAME "YAKIT_HOME"
!else if "${APP_ID}" S== "io.yaklang.integratedFullstackSecurityTool"  ; integratedFullstackSecurityTool
    !define EDITION_REG_KEY_NAME "一体化全栈安全检测工具_InstallPath"
    !define EDITION_ENV_VAR_NAME "INTEGRATEDFULLSTACKSECURITYTOOL_HOME"
!else if "${APP_ID}" S== "io.yaklang.ceintegratedFullstackSecurityTool"  ; integratedFullstackSecurityTool
    !define EDITION_REG_KEY_NAME "一体化全栈安全检测工具_InstallPath"
    !define EDITION_ENV_VAR_NAME "CEINTEGRATEDFULLSTACKSECURITYTOOL_HOME"
!else
    ; 未按 appId 登记的版本直接中止打包：沿用 Yakit 身份会让定制包读写同机 Yakit 的 InstallPath 与
    ; YAKIT_HOME（安装时回填并改写、卸载时删除），所以客户定制版本必须像上面那样显式登记一条。
    !error "yakit_build.nsh: 未登记的 APP_ID=${APP_ID}，请在本文件的 !if 链里显式登记注册表项与环境变量后再打包"
!endif

; 可执行文件名取打包器的实际产物名：PRODUCT_FILENAME 等于 executableName（未配置时为净化后的 productName），
; 客户改显示名但用 executableName 保留原 exe 名时，用 PRODUCT_NAME 会拼错
!define EDITION_EXE_NAME "${PRODUCT_FILENAME}"


Function DirectoryPageShow
    ; 获取目录页面的句柄
    FindWindow $0 "#32770" "" $HWNDPARENT
    ; 获取目录页面顶部文本控件的句柄
    GetDlgItem $1 $0 1006
    ${If} $IS_INSTALLED == "true"
        SendMessage $1 ${WM_SETTEXT} 0 "STR:检测到程序已经安装。点击安装会将旧程序卸载并重新进行安装。安装程序会自动迁移 yakit-projects 文件夹。"
    ${Else}
        SendMessage $1 ${WM_SETTEXT} 0 "STR:安装程序会自动迁移 yakit-projects 文件夹。"
    ${EndIf}
FunctionEnd

Function ForceQuit
    Quit
FunctionEnd

Function ShowInstallPermissionError
    MessageBox MB_OK|MB_ICONSTOP "安装失败：当前安装目录没有写入权限。$\r$\n$\r$\n目标目录：$INSTDIR$\r$\n$\r$\n请检查权限，或右键选择“以管理员身份运行”后重试。"
    Quit
FunctionEnd

Function EnsureInstallDirWritable
    ${If} $INSTDIR == ""
        Return
    ${EndIf}

    ClearErrors
    CreateDirectory "$INSTDIR"
    ${If} ${Errors}
        Call ShowInstallPermissionError
    ${EndIf}

    ; 通过创建临时文件预检查写权限，避免后续落到 NSIS 的内部错误提示
    ClearErrors
    FileOpen $0 "$INSTDIR\.__yakit_write_test__.tmp" w
    ${If} ${Errors}
        Call ShowInstallPermissionError
    ${EndIf}
    FileClose $0
    Delete "$INSTDIR\.__yakit_write_test__.tmp"
FunctionEnd


!insertmacro MUI_PAGE_WELCOME
!define MUI_PAGE_CUSTOMFUNCTION_SHOW DirectoryPageShow
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_PAGE_CUSTOMFUNCTION_SHOW FinishPageShow
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE FinishLeave
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_TEXT "创建桌面快捷方式"
!define MUI_FINISHPAGE_LINK "Yakit官网"
!define MUI_FINISHPAGE_LINK_LOCATION "https://yaklang.com"
!insertmacro MUI_PAGE_FINISH


Function FinishPageShow
    ${NSD_CreateCheckbox} 120u 130u 9u 9u ""
    Pop $DeleteOldEngine
    ${NSD_CreateLabel} 131u 130u 60% 16u "删除旧引擎"
    Pop $DeleteOldEngineLabel
     SetCtlColors $DeleteOldEngineLabel "0x000000" "TRANSPARENT"
    ${NSD_Check} $DeleteOldEngine
FunctionEnd

Function FinishLeave
    ${NSD_GetState} $mui.FinishPage.Run $0
    ${If} $0 <> 0
    ExecShell "open" "$INSTDIR\$EXE_NAME.exe"
    ${EndIf}
    ${NSD_GetState} $mui.FinishPage.ShowReadme $0
    ${If} $0 <> 0
    CreateShortCut "$DESKTOP\$EXE_NAME.lnk" "$INSTDIR\$EXE_NAME.exe"
    ${EndIf}
    ${NSD_GetState} $DeleteOldEngine $0
    ${If} $0 <> 0
        ; 删除旧引擎代码
        Delete /REBOOTOK $INSTDIR\yakit-projects\yak-engine\*yak-*
    ${EndIf}
    Quit
FunctionEnd



!macro checkInstalled
    ReadRegStr $INSTALL_PATH HKCU "Software\Yakit" $INSTALL_PATH_REG_KEY_NAME
    ${If} $INSTALL_PATH != ""
        ; set install path
        StrCpy $INSTDIR $INSTALL_PATH
    ${EndIf}

    ; 判断是否已安装
    ${If} ${FileExists} `$INSTDIR\$EXE_NAME.exe`
        StrCpy $IS_INSTALLED "true"
    ${EndIf}
!macroend

!macro checkIsUpdated
    ClearErrors
    ${GetParameters} $0
    ${GetOptions} $0 "--updated" $R0
    ${IfNot} ${Errors} ; 是更新
        StrCpy $IS_UPDATED "true"
    ${EndIf}
!macroend

!macro customInit
    ; 各版本使用独立的注册表项/可执行文件名/环境变量，身份由文首 EDITION_* 在打包期确定
    StrCpy $INSTALL_PATH_REG_KEY_NAME "${EDITION_REG_KEY_NAME}"
    StrCpy $EXE_NAME "${EDITION_EXE_NAME}"
    StrCpy $ENV_VAR_NAME "${EDITION_ENV_VAR_NAME}"

    ; 设置用户一开始的安装路径
    StrCpy $INSTDIR ""

    !insertmacro checkInstalled
    !insertmacro checkIsUpdated
!macroend

!macro customUnInit
    ; 身份由文首 EDITION_* 在打包期确定，不再靠 $INSTDIR 下的 exe 猜测：
    ; 猜错会让卸载程序去删别的版本的注册表项与环境变量
    StrCpy $INSTALL_PATH_REG_KEY_NAME "${EDITION_REG_KEY_NAME}"
    StrCpy $EXE_NAME "${EDITION_EXE_NAME}"
    StrCpy $ENV_VAR_NAME "${EDITION_ENV_VAR_NAME}"

    !insertmacro checkInstalled
    !insertmacro checkIsUpdated
!macroend


!macro customRemoveFiles
    ${If} $IS_UPDATED == "true"
        Goto continue
    ${EndIf}
    ; 删除安装目录
    MessageBox MB_YESNO "即将删除 $INSTDIR 文件夹，是否继续，选择否将取消卸载" IDYES continue IDNO cancelUninstall
    cancelUninstall:
        Quit
    continue:
    ; 如果保留了yakit-projects文件夹，将其从临时位置移回原始位置
    ${If} $KEEP_FOLDER == "true"
        Push "$INSTDIR"
        Push "yakit-projects"
        Call un.DeleteFoldersWithExclusion

        DELETE "$INSTDIR\$EXE_NAME.exe"
    ${Else}
        RMDir /r "$INSTDIR"
    ${EndIf}
    ; 删除桌面快捷方式
    Delete "$DESKTOP\$EXE_NAME.lnk"
    ; 非更新时才删除以下的东西
    ${If} $IS_UPDATED != "true"
        ; 删除开始菜单快捷方式
        Delete "$SMPROGRAMS\$EXE_NAME\*.*"
        Delete "$SMPROGRAMS\$StartMenuFolder\$EXE_NAME.lnk"
        RMDir "$SMPROGRAMS\$EXE_NAME"


        ; 删除注册表项
        DeleteRegValue HKCU "Software\Yakit" $INSTALL_PATH_REG_KEY_NAME

        ; 删除独立的环境变量
        DeleteRegValue HKCU "Environment" $ENV_VAR_NAME

        ; 广播 WM_SETTINGCHANGE，让已运行的进程刷新环境变量，删除值立即生效
        !insertmacro BroadcastEnvChange
    ${EndIf}
!macroend

!macro customInstall
    ; 写权限已在 Section Main 中探测，此处不再重复建删临时文件

    ; 创建 yakit-projects 文件夹
    DetailPrint "创建yakit-projects文件夹..."
    ClearErrors
    CreateDirectory "$INSTDIR\yakit-projects"
    ${If} ${Errors}
        Call ShowInstallPermissionError
    ${EndIf}

    ; Migrate yakit-projects folder
    ${If} "$PROFILE\yakit-projects" != "$INSTDIR\yakit-projects"
    ${AndIf} ${FileExists} "$PROFILE\yakit-projects"
        DetailPrint "正在迁移yakit-projects数据..."
        ClearErrors
        ; 旧版本数据可能包含多层目录和隐藏文件，这里必须递归复制，且不要在安装阶段直接删源目录
        nsExec::Exec '"$SYSDIR\cmd.exe" /C xcopy "$PROFILE\yakit-projects" "$INSTDIR\yakit-projects\\" /E /I /H /K /Y /C >nul 2>&1'
        Pop $0
        ${If} $0 != 0
            DetailPrint "迁移yakit-projects文件夹失败..."
        ${Else}
            DetailPrint "迁移yakit-projects文件夹成功..."
        ${EndIf}
    ${EndIf}

    ; 存储安装目录和环境变量
    DetailPrint "写入环境变量..."
    WriteRegStr HKCU "Software\Yakit" $INSTALL_PATH_REG_KEY_NAME "$INSTDIR"
    ; 使用版本独立的环境变量
    WriteRegStr HKCU "Environment" $ENV_VAR_NAME "$INSTDIR\yakit-projects"
    DetailPrint "已设置环境变量: $ENV_VAR_NAME = $INSTDIR\yakit-projects"
    ; 广播 WM_SETTINGCHANGE，让已运行的进程（explorer/终端等）刷新环境变量
    DetailPrint "正在刷新环境变量..."
    !insertmacro BroadcastEnvChange
    DetailPrint "环境变量刷新完成..."
    DetailPrint "正在安装..."
!macroend

Section "Main" SectionMain
   ; create new directory if not installed and choose folder is not empty
    ${If} $IS_INSTALLED != "true"
        Push "$INSTDIR"
        Call isEmptyDir
        Pop $0
        ${If} $0 == 0
            StrCpy $INSTDIR "$INSTDIR\$EXE_NAME"
        ${EndIf}
    ${EndIf}

    Call EnsureInstallDirWritable

SectionEnd

Section "Uninstall"
    ${If} $IS_UPDATED == "true"
        Goto keepFolder
    ${EndIf}
    MessageBox MB_YESNO "卸载时是否保留yakit-projects文件夹？" IDYES keepFolder IDNO continueUninstall
 keepFolder:
    StrCpy $KEEP_FOLDER "true"
    ; DetailPrint "保留yakit-projects文件夹..."
    ; SetOutPath $TEMP
    ; CopyFiles /SILENT "$INSTDIR\yakit-projects\*.*" "$TEMP\temp-yakit-projects"
    Goto continueUninstall
 continueUninstall:
SectionEnd


Function un.DeleteFoldersWithExclusion
 Exch $R0 ; exclude dir
 Exch
 Exch $R1 ; route dir
 Push $R2
 Push $R3


  ClearErrors
  FindFirst $R3 $R2 "$R1\*.*"


  Top:
   StrCmp $R2 "." Next
   StrCmp $R2 ".." Next
   StrCmp $R2 $R0 Exit
   IfFileExists "$R1\$R2\*.*" Jump DeleteFile

   Jump:
    Push '$R1\$R2'
    Push '$R0'
    Call un.DeleteFoldersWithExclusion

    Push "$R1\$R2"
    Call un.isEmptyDir
    Pop $0
    StrCmp $0 1 RmD Next

   RmD:
    RMDir /r $R1\$R2
    Goto Next

   DeleteFile:
    Delete '$R1\$R2'

   Next:
    ClearErrors
    FindNext $R3 $R2
    IfErrors Exit
   Goto Top

  Exit:
  FindClose $R3

 Pop $R3
 Pop $R2
 Pop $R1
 Pop $R0

FunctionEnd

Function isEmptyDir
  # Stack ->                    # Stack: <directory>
  Exch $0                       # Stack: $0
  Push $1                       # Stack: $1, $0
  FindFirst $0 $1 "$0\*.*"
  strcmp $1 "." 0 _notempty
    FindNext $0 $1
    strcmp $1 ".." 0 _notempty
      ClearErrors
      FindNext $0 $1
      IfErrors 0 _notempty
        FindClose $0
        Pop $1                  # Stack: $0
        StrCpy $0 1
        Exch $0                 # Stack: 1 (true)
        goto _end
     _notempty:
       FindClose $0
       Pop $1                   # Stack: $0
       StrCpy $0 0
       Exch $0                  # Stack: 0 (false)
  _end:
FunctionEnd


Function un.isEmptyDir
  # Stack ->                    # Stack: <directory>
  Exch $0                       # Stack: $0
  Push $1                       # Stack: $1, $0
  FindFirst $0 $1 "$0\*.*"
  strcmp $1 "." 0 _notempty
    FindNext $0 $1
    strcmp $1 ".." 0 _notempty
      ClearErrors
      FindNext $0 $1
      IfErrors 0 _notempty
        FindClose $0
        Pop $1                  # Stack: $0
        StrCpy $0 1
        Exch $0                 # Stack: 1 (true)
        goto _end
     _notempty:
       FindClose $0
       Pop $1                   # Stack: $0
       StrCpy $0 0
       Exch $0                  # Stack: 0 (false)
  _end:
FunctionEnd
