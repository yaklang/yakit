import type { FC, SVGProps } from 'react'

/** 识图能力图标，图标库尚未发布，先本地维护，发布后替换为 @yakit-libs/yakit-ui-icons 中的图标 */
export const ModelImageInputIcon: FC<SVGProps<SVGSVGElement>> = (props) => (
  <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" {...props}>
    <path
      d="M15.5 17L14 15.5L10.0303 11.5303C9.69077 11.1907 9.23022 11 8.75 11C8.26978 11 7.80923 11.1907 7.46967 11.5303L3 16M3 16V18.9999C3 20.1045 3.89543 20.9999 5 20.9999H19C20.1046 20.9999 21 20.1045 21 18.9999V16M3 16V4.99991C3 3.89534 3.89543 2.99991 5 2.99991H13M21 16L18.5303 13.5303C18.1908 13.1907 17.7302 13 17.25 13C16.7698 13 16.3092 13.1907 15.9697 13.5303L14 15.5M21 16V8.99991M14 6.49983C14 6.49983 15.6103 6.78656 16.5 8.96216C16.5 8.96216 18.1765 3.96216 21 2.96216"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)
