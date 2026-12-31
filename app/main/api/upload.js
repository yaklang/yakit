const { appResourcePath } = require('../runtimePaths')
const { service, httpApi } = require('../httpServer')
const { ipcMain } = require('electron')
const fs = require('fs')
const customPath = require('path')
const FormData = require('form-data')
const { Readable } = require('stream')
const { hashChunk, formatApiErrorDetail } = require('../toolsFunc')
const { DISPOSAL_ATTACHMENT_TYPES, uploadDisposalAttachmentFile } = require('../disposalAttachmentUpload')
const { assertTrustedAppSender } = require('../security')
const { activateLicenseBatch } = require('../licenseActivationBatch')

module.exports = (win, getClient) => {
  ipcMain.handle('license-activation-batch', (event, params) => {
    assertTrustedAppSender(event, 'license-activation-batch')
    return activateLicenseBatch(params, service)
  })

  ipcMain.handle('upload-group-data', async (event, params) => {
    const { path } = params
    // 创建数据流
    try {
      const readerStream = fs.createReadStream(path) // 可以像使用同步接口一样使用它。
      const formData = new FormData()
      formData.append('file', readerStream)
      const headers = {
        'Content-Type': `multipart/form-data; boundary=${formData.getBoundary()}`,
      }
      const res = httpApi({
        method: 'post',
        url: 'update/plugins/group',
        data: formData,
        headers,
      })
      return res
    } catch (error) {
      throw error
    }
  })

  ipcMain.handle('get-template-file', async (event, args) => {
    const filePath = appResourcePath('assets', '导入模板.xlsx')
    const fileData = fs.readFileSync(filePath)
    return fileData.toString('base64')
  })

  const postProject = ({
    url,
    chunkStream,
    chunkIndex,
    totalChunks,
    fileName,
    type,
    fileHash,
    base64,
    imgInfo,
    token,
    isDisposalAttachment = false,
  }) => {
    return new Promise((resolve, reject) => {
      const percent = (chunkIndex + 1) / totalChunks
      const formData = new FormData()
      if (base64 && imgInfo) {
        let readable = getBase64ImgToFormData(base64)
        formData.append('file', readable, { ...imgInfo })
      } else if (isDisposalAttachment) {
        formData.append('file', chunkStream, { filename: fileName })
      } else {
        formData.append('file', chunkStream)
      }
      formData.append('index', chunkIndex)
      formData.append('totalChunks', totalChunks)
      formData.append('fileName', fileName)
      formData.append('type', type)
      // 与 Web postPackage 对齐：业务 hash 走 hash 字段；保留 fileHash 兼容旧接口
      if (fileHash) {
        formData.append('hash', fileHash)
        formData.append('fileHash', fileHash)
      }
      // console.log("参数---", fileName, fileHash)
      httpApi({
        method: 'post',
        url,
        data: formData,
        headers: { 'Content-Type': `multipart/form-data; boundary=${formData.getBoundary()}` },
        timeout: isDisposalAttachment ? 5 * 60 * 1000 : percent === 1 && totalChunks > 3 ? 60 * 1000 * 10 : 60 * 1000,
        argParams: {
          // 附件分片使用文件流，失败后需重新选择上传，不能重用已消费的流。
          retryCount: isDisposalAttachment ? 1 : 3,
        },
      })
        .then(async (res) => {
          const progress = Math.floor(percent * 100)
          win.webContents.send(`callback-split-upload-${token}`, {
            res,
            progress,
          })
          if (res.code !== 200) {
            let detail = '未知错误'
            if (res?.data?.reason != null) {
              detail = formatApiErrorDetail(res.data.reason)
            } else if (res?.data != null) {
              detail = formatApiErrorDetail(res.data)
            } else if (res?.message != null) {
              const m = res.message
              detail =
                typeof m === 'object' && m !== null && m.message != null
                  ? formatApiErrorDetail(m.message)
                  : formatApiErrorDetail(m)
            } else if (res) {
              detail = formatApiErrorDetail({
                code: res.code,
                data: res.data,
                message: res.message,
              })
            }
            reject(`code ${res.code}: ${detail}`)
            return
          }
          resolve(res)
        })
        .catch((err) => {
          reject(isDisposalAttachment ? `附件上传失败：${err}` : `重传三次失败：${err}`)
        })
    })
  }

  // 将base64图片信息转换为FormData
  const getBase64ImgToFormData = (base64) => {
    // 去掉 Base64 字符串前缀
    const data = base64.replace(/^data:image\/\w+;base64,/, '')
    // 将 Base64 转换为二进制 Buffer
    const binaryData = Buffer.from(data, 'base64')
    const readable = new Readable()
    readable._read = () => {}
    readable.push(binaryData)
    readable.push(null)
    return readable
  }

  // 上传状态
  let TaskStatus = true
  // 分片上传
  ipcMain.handle('split-upload', (event, params) => {
    return new Promise(async (resolve, reject) => {
      // console.log("params---",params);
      // path为文件路径 token为切片进度回调 url为接口
      const { url, path, token, type = '', filedHash, base64, imgInfo } = params
      if (!type) {
        reject('type必传')
        return
      }
      // base64上传时不用分片
      if (base64 && imgInfo) {
        try {
          const res = await postProject({
            url,
            chunkIndex: 0,
            totalChunks: 1,
            fileName: imgInfo.filename || 'image.png',
            type,
            fileHash: filedHash,
            base64,
            imgInfo,
            token,
          })
          resolve({ TaskStatus: true, resArr: [res] })
        } catch (error) {
          reject(error)
        }

        return
      }
      if (DISPOSAL_ATTACHMENT_TYPES.has(type)) {
        if (!path || !filedHash) {
          reject('附件路径和业务标识必填')
          return
        }
        try {
          resolve(
            await uploadDisposalAttachmentFile({
              path,
              url,
              token,
              type,
              filedHash,
              postChunk: postProject,
            }),
          )
        } catch (error) {
          reject(error)
        }
        return
      }
      // 获取文件名
      const fileName = customPath.basename(path)
      // 文件大小（以字节为单位）
      const size = fs.statSync(path).size
      // 5GB 的字节数
      const fiveGBInBytes = 5 * 1024 * 1024 * 1024
      if (size > fiveGBInBytes) {
        reject('上传大小不可大于5GB')
        return
      }
      // 每块分片大小
      const chunkSize = 60 * 1024 * 1024 // 每个分片的大小，这里设置为60MB
      // 计算分片总数
      const totalChunks = Math.ceil(size / chunkSize)
      // 计算整个文件Hash
      const fileHash = await hashChunk({ path })
      const fileHashTime = `${fileHash}-${Date.now()}`
      TaskStatus = true
      let resArr = []
      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        if (TaskStatus) {
          try {
            let add = chunkIndex === 0 ? 0 : 1
            const start = chunkIndex * chunkSize + add
            const end = Math.min((chunkIndex + 1) * chunkSize, size)
            // 创建当前分片的读取流
            const chunkStream = fs.createReadStream(path, { start, end })
            const res = await postProject({
              url,
              chunkStream,
              chunkIndex,
              totalChunks,
              fileName,
              type,
              fileHash: filedHash,
              token,
            })
            resArr.push(res)
          } catch (error) {
            reject(error)
            TaskStatus = false
          }
        }
      }
      resolve({ TaskStatus, resArr })
    })
  })
  ipcMain.handle('cancle-split-upload', (event, params) => {
    return new Promise(async (resolve, reject) => {
      TaskStatus = false
      resolve()
    })
  })

  // http-上传图片-通过路径上传
  ipcMain.handle('http-upload-img-path', async (event, params) => {
    const { path } = params
    // 创建数据流,可以像使用同步接口一样使用它
    const readerStream = fs.createReadStream(path) // 。

    const formData = new FormData()
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (key !== 'path' && key !== 'url') {
          formData.append(key, value || undefined)
        }
      })
    }
    formData.append('file_name', readerStream)
    const res = httpApi({
      method: 'post',
      url: 'upload/img',
      data: formData,
      headers: { 'Content-Type': `multipart/form-data; boundary=${formData.getBoundary()}` },
      argParams: { cancelInterrupt: true },
    })
    return res
  })
  // http-上传图片-通过base64上传
  ipcMain.handle('http-upload-img-base64', async (event, params) => {
    const { base64, imgInfo } = params

    // 去掉 Base64 字符串前缀
    const data = base64.replace(/^data:image\/\w+;base64,/, '')
    // 将 Base64 转换为二进制 Buffer
    const binaryData = Buffer.from(data, 'base64')
    const readable = new Readable()
    readable._read = () => {}
    readable.push(binaryData)
    readable.push(null)

    const formData = new FormData()
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (key !== 'base64' && key !== 'imgInfo') {
          formData.append(key, value || undefined)
        }
      })
    }
    formData.append('file_name', readable, { ...imgInfo })
    const res = await httpApi({
      method: 'post',
      url: 'upload/img',
      data: formData,
      headers: { 'Content-Type': `multipart/form-data; boundary=${formData.getBoundary()}` },
      argParams: { cancelInterrupt: true },
    })

    return res
  })

  // http-上传文件-5MB以下
  ipcMain.handle('http-upload-file', async (event, params) => {
    const { path, name } = params
    // 创建数据流
    try {
      const readerStream = fs.createReadStream(path)

      const formData = new FormData()
      formData.append('file', readerStream)
      formData.append('fileName', name)
      const headers = {
        'Content-Type': `multipart/form-data; boundary=${formData.getBoundary()}`,
      }
      const res = httpApi({
        method: 'post',
        url: 'upload/file',
        data: formData,
        headers,
        argParams: { cancelInterrupt: true },
      })
      return res
    } catch (error) {
      throw error
    }
  })
}
