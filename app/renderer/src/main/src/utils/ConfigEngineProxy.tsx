import { Tag } from '@yakit-libs/yakit-ui'
import type React from 'react'
import { useEffect, useState } from 'react'
import { useMemoizedFn } from 'ahooks'
import { Form, Space } from 'antd'
import { info } from '@/utils/notification'
import { ReloadOutlined } from '@ant-design/icons'
import { InputItem } from '@/utils/inputUtil'
import { getRemoteValue, setRemoteValue } from '@/utils/kv'
import { removeRepeatedElement } from '@/utils/str'
import { JSONParseLog } from './tool'
import { yakitEngine } from '@/services/electronBridge'
import { useI18nNamespaces } from '@/i18n/useI18nNamespaces'
import i18n from '@/i18n/i18n'
import { showYakitModal } from '@/components/yakitUI/YakitModal/YakitModalConfirm'
import { YakitButton } from '@/components/yakitUI/YakitButton/YakitButton'
import { YakitAlert } from '@/components/yakitUI/YakitAlert/YakitAlert'

const tOriginal = i18n.getFixedT(null, 'utils')

export interface ConfigEngineProxyProp {}

const HISTORY_ENGINE_PROXY = 'HISTORY_ENGINE_PROXY'
export const ConfigEngineProxy: React.FC<ConfigEngineProxyProp> = (props) => {
  const { t, i18n } = useI18nNamespaces(['utils'])
  const [proxy, setProxy] = useState('')
  const [loading, setLoading] = useState(false)
  const [historyProxy, setHistoryProxy] = useState<string[]>([])

  const update = useMemoizedFn(() => {
    setLoading(true)
    yakitEngine
      .getDefaultProxy()
      .then((e: { Proxy: string }) => {
        setProxy(e.Proxy)
      })
      .finally(() => setTimeout(() => setLoading(false), 300))
  })

  useEffect(() => {
    update()

    getRemoteValue(HISTORY_ENGINE_PROXY).then((e) => {
      try {
        const arr: string[] = JSONParseLog(e, { page: 'ConfigEngineProxy' })
        setHistoryProxy(removeRepeatedElement(arr))
      } catch (e) {}
    })
  }, [])

  return (
    <Form
      onSubmitCapture={(e) => {
        e.preventDefault()

        setLoading(true)
        yakitEngine
          .setDefaultProxy({
            Proxy: proxy,
          })
          .then(() => {
            try {
              if (historyProxy.includes(proxy)) {
                const newHistories = historyProxy.filter((i) => i !== proxy)
                newHistories.unshift(proxy)
                setRemoteValue(HISTORY_ENGINE_PROXY, JSON.stringify(newHistories))
                setHistoryProxy([...newHistories])
              } else {
                historyProxy.unshift(proxy)
                setRemoteValue(HISTORY_ENGINE_PROXY, JSON.stringify(historyProxy))
                setHistoryProxy([...historyProxy])
              }
            } catch (e) {}

            info(t('ConfigEngineProxy.saveSuccess'))
          })
          .finally(() => setTimeout(() => setLoading(false), 300))
      }}
      labelCol={{ span: 5 }}
      wrapperCol={{ span: 14 }}
    >
      <Form.Item label={' '} colon={false}>
        <YakitAlert
          closable={false}
          type={'info'}
          message={
            <>
              <Space direction={'vertical'}>
                <Space>
                  <div>{t('ConfigEngineProxy.currentProxy')}</div>
                  <Tag color="error">{proxy}</Tag>
                  <YakitButton type={'text'} icon={<ReloadOutlined />} onClick={update} />
                </Space>
                <div>{t('ConfigEngineProxy.hint')}</div>
              </Space>
            </>
          }
        />
      </Form.Item>
      <InputItem
        label={t('ConfigEngineProxy.proxyLabel')}
        value={proxy}
        setValue={setProxy}
        autoComplete={historyProxy}
        help={t('ConfigEngineProxy.proxyHelp')}
      />
      <Form.Item colon={false} label={' '}>
        <YakitButton loading={loading} type="primary" htmlType="submit">
          {' '}
          {t('ConfigEngineProxy.updateProxy')}{' '}
        </YakitButton>
      </Form.Item>
    </Form>
  )
}

export const showConfigEngineProxyForm = () => {
  const m = showYakitModal({
    title: (modalT) => modalT('ConfigEngineProxy.modalTitle'),
    width: 800,
    content: (
      <>
        <ConfigEngineProxy />
      </>
    ),
    onOk: () => {
      m.destroy()
    },
  })
}
