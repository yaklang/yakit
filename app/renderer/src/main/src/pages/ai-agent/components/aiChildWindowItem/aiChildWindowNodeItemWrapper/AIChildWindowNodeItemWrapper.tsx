import { AIChatQSDataTypeEnum } from '@/pages/ai-re-act/hooks/aiRender'
import { QuestionSummary } from '@/pages/ai-re-act/clarification/QuestionSummary/QuestionSummary'
import { ComponentCard } from '@/pages/ai-re-act/display-ui/ComponentCard/ComponentCard'
import { type FC, memo } from 'react'
import { AIImageModelRead } from '../../aiChatListItem/aiNodeItem/AIImageModelRead'
import { AIModelErrorPrompt } from '../../aiChatListItem/aiModelErrorPrompt/AIModelErrorPrompt'
import { AIHttpFlowFuzzStatusCard } from '../../aiHttpFlowFuzzStatusCard/AIHttpFlowFuzzStatusCard'
import { AIReportFinishCard } from '../../aiReportFinishCard/AIReportFinishCard'
import { browserHandoffQuestion } from '@/pages/ai-re-act/interactive-ui/browserHandoff'
import AIChildWindowGroupStreamNode from '../aiChildWindowGroupStreamNode/AIChildWindowGroupStreamNode'
import AIChildWindowStreamCard from '../aiChildWindowStreamCard/AIChildWindowStreamCard'
import AIChildWindowToolInvokerCard from '../aiChildWindowToolInvokerCard/AIChildWindowToolInvokerCard'
import {
  AIThought,
  AITriageChatContentWrapper,
} from '../../aiChatListItemWrapper/aiItemContentWrapper/AIItemContentWrapper'
import { AIToolDecision } from '../../aiToolDecision/AIToolDecision'
import AiFailPlanCard from '../../aiFailPlanCard/AiFailPlanCard'
import type { AIChildWindowNodeItemWrapperProps } from './type'

/**
 * 子窗口版 node item 包装器。
 */
const AIChildWindowNodeItemWrapper: FC<AIChildWindowNodeItemWrapperProps> = memo(
  ({ itemData, groupIndex, renderNum }) => {
    switch (itemData.type) {
      case AIChatQSDataTypeEnum.UI_COMPONENT:
        return <ComponentCard key={itemData.id} item={itemData} />
      case AIChatQSDataTypeEnum.UI_QUESTION:
        return <QuestionSummary key={itemData.id} item={itemData} readOnly />
      case AIChatQSDataTypeEnum.TOOL_RESULT:
        return <AIChildWindowToolInvokerCard itemData={itemData} renderNum={renderNum} />

      case AIChatQSDataTypeEnum.HTTP_FLOW_FUZZ_STATUS:
        return <AIHttpFlowFuzzStatusCard item={itemData} renderNum={renderNum} isChildWindow={true} />
      case AIChatQSDataTypeEnum.REPORT_FINISH:
        return <AIReportFinishCard item={itemData} renderNum={renderNum} isChildWindow={true} />
      case AIChatQSDataTypeEnum.BROWSER_HANDOFF:
        return <QuestionSummary key={itemData.id} item={browserHandoffQuestion(itemData, '')} readOnly />
      case AIChatQSDataTypeEnum.AI_API_REQUEST_FAILED:
        return <AIModelErrorPrompt item={itemData} renderNum={renderNum} isChildWindow={true} />
      case AIChatQSDataTypeEnum.STREAM:
        if (itemData.parentGroupToken) {
          return <AIChildWindowGroupStreamNode itemData={itemData} renderNum={renderNum} groupIndex={groupIndex} />
        } else {
          // 组
          return <AIChildWindowStreamCard itemData={itemData} renderNum={renderNum} />
        }
      case AIChatQSDataTypeEnum.QUESTION:
        return null
      case AIChatQSDataTypeEnum.RESULT:
        return <AITriageChatContentWrapper isAnswer={true} itemData={itemData} renderNum={renderNum} />
      case AIChatQSDataTypeEnum.IMAGE_MODEL_READ:
        return <AIImageModelRead item={itemData} />
      case AIChatQSDataTypeEnum.THOUGHT:
        return <AIThought itemData={itemData} renderNum={renderNum} />
      case AIChatQSDataTypeEnum.USER_MANUAL_INTERVENTION:
        return null
      case AIChatQSDataTypeEnum.TOOL_CALL_DECISION:
        return <AIToolDecision item={itemData} renderNum={renderNum} />
      case AIChatQSDataTypeEnum.END_PLAN_AND_EXECUTION:
        return null
      case AIChatQSDataTypeEnum.FAIL_PLAN_AND_EXECUTION:
      case AIChatQSDataTypeEnum.FAIL_REACT:
        return <AiFailPlanCard itemData={itemData} renderNum={renderNum} />
      default:
        return null
    }
  },
)
export default AIChildWindowNodeItemWrapper
