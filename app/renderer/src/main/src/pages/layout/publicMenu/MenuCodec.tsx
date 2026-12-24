import React, { useMemo, useState } from 'react'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { ChevronUpIcon } from '@yakit-libs/yakit-ui-icons/oldicon/ChevronUpIcon'
import { YakitMenu } from '@/components/yakitUI/YakitMenu/YakitMenu'
import { YakitPopover } from '@/components/yakitUI/YakitPopover/YakitPopover'
import type { YakitMenuItemProps } from '@/components/yakitUI/YakitMenu/YakitMenu'
import { YakitInput } from '@/components/yakitUI/YakitInput/YakitInput'
import { CopyComponents } from '@/components/yakitUI/YakitTag/YakitTag'
import { useDebounceFn, useMemoizedFn, useRequest } from 'ahooks'
import { yakitNotify } from '@/utils/notification'

import classNames from 'classnames'
import styles from './MenuCodec.module.scss'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'

import { ChevronDownOutlined, SwitchHorizontalOutlined } from '@yakit-libs/yakit-ui-icons/outline'

const { ipcRenderer } = window.require('electron')

const runCodec = (key: string, text: string): Promise<{ Result: string }> => {
  const newCodec = (CodecType: string, Params: { Key: string; Value: string }[] = []) =>
    ipcRenderer.invoke('NewCodec', { Text: text, WorkFlow: [{ CodecType, Params }] })

  if (key === 'fuzztag') {
    return newCodec('Fuzz', [
      { Key: 'timeout', Value: '10' },
      { Key: 'limit', Value: '10000' },
    ])
  }
  if (['SHA-256', 'SHA-512'].includes(key)) return newCodec('SHA2', [{ Key: 'size', Value: key }])
  if (['MD5', 'SM3', 'SHA1'].includes(key)) return newCodec(key)
  return ipcRenderer.invoke('Codec', { Type: key, Text: text, Params: [], ScriptName: '' })
}

interface MenuCodecProps {}

export const MenuCodec: React.FC<MenuCodecProps> = React.memo((props) => {
  const { t, i18nRefresh } = useI18nNamespaces(['layout'])
  const [selectedKey, setSelectedKey] = useState('')
  const [question, setQuestion] = useState('')
  const [answer, setAnswer] = useState('')

  const { run, cancel } = useRequest(runCodec, {
    manual: true,
    onSuccess: (data) => setAnswer(data?.Result || ''),
    onError: (err) => yakitNotify('error', `${err}`),
  })
  const autoCodec = useDebounceFn(run, { wait: 500 })

  // 同时取消等待中的转换，并忽略已发出请求的迟到结果。
  const cancelCodec = () => {
    autoCodec.cancel()
    cancel()
  }

  const selectCodec = useMemoizedFn((key: string) => {
    setSelectedKey(key)
    autoCodec.cancel()
    if (question) run(key, question)
  })

  const onInput = (value: string) => {
    setQuestion(value)
    if (!selectedKey) return
    cancelCodec()
    if (value) autoCodec.run(selectedKey, value)
    else setAnswer('')
  }

  const [codeShow, setCodeShow] = useState<boolean>(false)

  const codeMenuInfo = useMemo<YakitMenuItemProps[]>(() => {
    return [
      { key: 'base64', label: t('Layout.MenuCodec.base64') },
      { key: 'htmlencode', label: t('Layout.MenuCodec.htmlencode') },
      { key: 'htmlencode-hex', label: t('Layout.MenuCodec.htmlencodeHex') },
      { key: 'htmlescape', label: t('Layout.MenuCodec.htmlescape') },
      { key: 'urlencode', label: t('Layout.MenuCodec.urlencode') },
      { key: 'urlescape', label: t('Layout.MenuCodec.urlescape') },
      { key: 'urlescape-path', label: t('Layout.MenuCodec.urlescapePath') },
      { key: 'double-urlencode', label: t('Layout.MenuCodec.doubleUrlencode') },
      { key: 'hex-encode', label: t('Layout.MenuCodec.hexEncode') },
      { key: 'json-unicode', label: t('Layout.MenuCodec.jsonUnicode') },
      { key: 'MD5', label: t('Layout.MenuCodec.MD5') },
      { key: 'SM3', label: t('Layout.MenuCodec.SM3') },
      { key: 'SHA1', label: t('Layout.MenuCodec.SHA1') },
      { key: 'SHA-256', label: t('Layout.MenuCodec.SHA256') },
      { key: 'SHA-512', label: t('Layout.MenuCodec.SHA512') },
    ]
  }, [i18nRefresh])

  const codeMenu = useMemo(
    () => (
      <YakitMenu width={245} selectedKeys={[selectedKey]} data={codeMenuInfo} onClick={({ key }) => selectCodec(key)} />
    ),
    [codeMenuInfo, selectedKey, selectCodec],
  )
  const [decodeShow, setDecodeShow] = useState<boolean>(false)
  const decodeMenuInfo = useMemo<YakitMenuItemProps[]>(() => {
    return [
      { key: 'base64-decode', label: t('Layout.MenuCodec.base64Decode') },
      { key: 'htmldecode', label: t('Layout.MenuCodec.htmldecode') },
      { key: 'urlunescape', label: t('Layout.MenuCodec.urlunescape') },
      { key: 'urlunescape-path', label: t('Layout.MenuCodec.urlunescapePath') },
      { key: 'double-urldecode', label: t('Layout.MenuCodec.doubleUrldecode') },
      { key: 'hex-decode', label: t('Layout.MenuCodec.hexDecode') },
      { key: 'json-unicode-decode', label: t('Layout.MenuCodec.jsonUnicodeDecode') },
    ]
  }, [i18nRefresh])
  const decodeMenu = useMemo(
    () => (
      <YakitMenu
        width={142}
        selectedKeys={[selectedKey]}
        data={decodeMenuInfo}
        onClick={({ key }) => selectCodec(key)}
      />
    ),
    [decodeMenuInfo, selectedKey, selectCodec],
  )

  const exchangeValue = useMemoizedFn(() => {
    cancelCodec()
    setQuestion(answer)
    setAnswer(question)
  })

  return (
    <div className={styles['menu-codec-wrapper']}>
      <div className={styles['func-btn-body']}>
        <YakitPopover
          classNames={{ root: styles['codec-menu-popover'] }}
          placement="bottomLeft"
          content={decodeMenu}
          open={codeShow}
          onOpenChange={(visible) => setCodeShow(visible)}
        >
          <YakitButton
            size="small"
            type={decodeMenuInfo.some((item) => item.key === selectedKey) ? 'primary' : 'outline2'}
            onClick={(e) => e.preventDefault()}
          >
            <div className={styles['codec-menu-btn']}>
              {t('Layout.MenuCodec.decode')}
              {codeShow ? <ChevronUpIcon /> : <ChevronDownOutlined size={16} />}
            </div>
          </YakitButton>
        </YakitPopover>
        <YakitPopover
          classNames={{ root: styles['codec-menu-popover'] }}
          placement="bottomLeft"
          content={codeMenu}
          open={decodeShow}
          onOpenChange={(visible) => setDecodeShow(visible)}
        >
          <YakitButton
            size="small"
            type={codeMenuInfo.some((item) => item.key === selectedKey) ? 'primary' : 'outline2'}
            onClick={(e) => e.preventDefault()}
          >
            <div className={styles['encode-menu-btn']}>
              {t('Layout.MenuCodec.encode')}
              {decodeShow ? <ChevronUpIcon /> : <ChevronDownOutlined size={16} />}
            </div>
          </YakitButton>
        </YakitPopover>
        <YakitButton
          size="small"
          type={selectedKey === 'fuzztag' ? 'primary' : 'outline2'}
          onClick={() => selectCodec('fuzztag')}
        >
          {t('Layout.MenuCodec.fuzztag')}
        </YakitButton>
      </div>
      <div className={styles['input-textarea-wrapper']}>
        <YakitInput.TextArea
          className={styles['input-textarea-body']}
          value={question}
          onChange={(e) => onInput(e.target.value)}
          isShowResize={false}
        />
        <div className={styles['input-textarea-copy']}>
          <CopyComponents
            className={classNames(styles['copy-icon-style'], { [styles['copy-icon-ban']]: !question })}
            copyText={question}
            iconColor={question ? 'var(--Colors-Use-Neutral-Text-3-Secondary)' : 'var(--Colors-Use-Neutral-Disable)'}
          />
        </div>
      </div>
      <div className={styles['exchange-btn-wrapper']}>
        <div className={styles['exchange-btn']} onClick={exchangeValue}>
          <SwitchHorizontalOutlined size={16} />
        </div>
      </div>
      <div className={styles['input-textarea-wrapper']}>
        <YakitInput.TextArea
          className={styles['input-textarea-body']}
          value={answer}
          onChange={(e) => {
            cancelCodec()
            setAnswer(e.target.value)
          }}
          isShowResize={false}
        />
        <div className={styles['input-textarea-copy']}>
          <CopyComponents
            className={classNames(styles['copy-icon-style'], { [styles['copy-icon-ban']]: !answer })}
            copyText={answer}
            iconColor={answer ? 'var(--Colors-Use-Neutral-Text-3-Secondary)' : 'var(--Colors-Use-Neutral-Disable)'}
          />
        </div>
      </div>
    </div>
  )
})
