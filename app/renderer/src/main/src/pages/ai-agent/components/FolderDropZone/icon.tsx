import { useId, type SVGProps } from 'react'

export const FolderDropColorful = (props: SVGProps<SVGSVGElement>) => {
  const id = useId()
  return (
    <svg width="50" height="45" viewBox="0 0 50 45" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <g filter={`url(#${id}-shadow)`}>
        <path
          d="M3.15723 36.7714V6.59997C3.15723 4.2952 4.30961 3.14282 6.61437 3.14282H16.6715C19.8144 3.14282 20.4429 6.59997 24.5287 6.59997H40.8715C43.1763 6.59997 44.3287 7.75235 44.3287 10.0571V34.5714C44.3287 37.0857 43.1763 38.3428 40.8715 38.3428H6.61437C4.51913 38.3428 3.36675 37.819 3.15723 36.7714Z"
          fill={`url(#${id}-back)`}
        />
        <path
          d="M41.1858 9.11426H6.30008C4.56433 9.11426 3.15723 10.5214 3.15723 12.2571V34.8857C3.15723 36.6214 4.56433 38.0285 6.30008 38.0285H41.1858C42.9216 38.0285 44.3287 36.6214 44.3287 34.8857V12.2571C44.3287 10.5214 42.9216 9.11426 41.1858 9.11426Z"
          fill={`url(#${id}-front)`}
          strokeWidth="0.314286"
          stroke="#2EB6F2"
        />
        <path
          d="M41.1858 9.11426H6.30008C4.56433 9.11426 3.15723 10.5214 3.15723 12.2571V34.8857C3.15723 36.6214 4.56433 38.0285 6.30008 38.0285H41.1858C42.9216 38.0285 44.3287 36.6214 44.3287 34.8857V12.2571C44.3287 10.5214 42.9216 9.11426 41.1858 9.11426Z"
          fill={`url(#${id}-gloss)`}
        />
        <g opacity="0.5">
          <path d="M4.1001 34.2571H43.3858M4.41438 35.5142H43.0715" strokeWidth="0.44" stroke="#1E97D4" />
        </g>
        <g opacity="0.5">
          <path d="M4.41455 34.8857H43.386M4.72884 36.1429H42.7574" strokeWidth="0.377143" stroke="white" />
        </g>
        <path
          d="M39.9289 30.1714L46.2146 34.5714L43.0717 34.8857L44.9574 38.3428L43.0717 39.2857L41.186 35.5142L39.3003 37.7142L39.9289 30.1714Z"
          fill="currentColor"
          strokeWidth="0.691429"
          strokeLinejoin="round"
          stroke="white"
        />
      </g>
      <defs>
        <filter
          id={`${id}-shadow`}
          x="-0.471191"
          y="-1.4"
          width="50.0317"
          height="50"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feFlood floodOpacity="0" result="BackgroundImageFix" />
          <feColorMatrix
            in="SourceAlpha"
            type="matrix"
            values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0"
            result="hardAlpha"
          />
          <feOffset dy="1.6" />
          <feGaussianBlur stdDeviation="1.5" />
          <feColorMatrix type="matrix" values="0 0 0 0 0.09 0 0 0 0 0.25 0 0 0 0 0.45 0 0 0 0.22 0" />
          <feBlend mode="normal" in2="BackgroundImageFix" result="effect1_dropShadow_159450_31858" />
          <feBlend mode="normal" in="SourceGraphic" in2="effect1_dropShadow_159450_31858" result="shape" />
        </filter>
        <linearGradient
          id={`${id}-back`}
          x1="3.15723"
          y1="3.14282"
          x2="3.15723"
          y2="38.3428"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#05B8F9" />
          <stop offset="0.18" stopColor="#0084BE" />
          <stop offset="1" stopColor="#239DDA" />
        </linearGradient>
        <linearGradient
          id={`${id}-front`}
          x1="3.15723"
          y1="9.11426"
          x2="3.15723"
          y2="38.0285"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#9CE8FF" />
          <stop offset="0.07" stopColor="#64D6FF" />
          <stop offset="0.82" stopColor="#6AD3FA" />
          <stop offset="1" stopColor="#38BBEB" />
        </linearGradient>
        <linearGradient
          id={`${id}-gloss`}
          x1="3.15723"
          y1="9.11426"
          x2="42.7634"
          y2="20.3934"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#008BC9" stopOpacity="0.22" />
          <stop offset="0.25" stopColor="#ABE6FF" stopOpacity="0.18" />
          <stop offset="0.74" stopColor="#B9EFFF" stopOpacity="0.06" />
          <stop offset="1" stopColor="#008BC9" stopOpacity="0.23" />
        </linearGradient>
      </defs>
    </svg>
  )
}

export const RocketColorful = (props: SVGProps<SVGSVGElement>) => {
  const id = useId()
  return (
    <svg width="84" height="44" viewBox="0 0 84 44" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <path
        d="M0.0429688 18.543C10.3096 12.2573 21.4144 8.59059 33.3573 7.54297V9.74297C22.8811 9.74297 11.7763 12.6763 0.0429688 18.543Z"
        fill={`url(#${id}-trail)`}
      />
      <path
        d="M46.2427 8.80005C55.8808 10.2667 65.3093 13.2 74.5284 17.6M68.8712 18.2286L74.5284 17.6L71.6998 12.8858"
        strokeWidth="0.942857"
        strokeLinecap="round"
        strokeLinejoin="round"
        stroke="currentColor"
      />
      <path
        d="M34.6141 6.60007L33.3569 3.45721C35.8712 3.24769 37.8617 4.08578 39.3284 5.9715V11.3144C38.0712 12.9905 36.0807 13.8286 33.3569 13.8286L34.9284 10.6858L34.6141 6.60007Z"
        fill="currentColor"
        fillOpacity="0.85"
      />
      <path d="M32.4141 6.28564H35.8712V10.9999H32.4141V6.28564Z" fill="currentColor" fillOpacity="0.55" />
      <path
        d="M34.2998 5.9714C39.3284 4.92378 44.0427 5.86663 48.4427 8.79997C44.4617 11.5238 39.7474 12.3619 34.2998 11.3143V5.9714Z"
        fill="currentColor"
      />
      <path
        d="M34.6143 6.28563C39.2238 5.23801 43.8333 6.07611 48.4428 8.79992L34.6143 8.17134V6.28563Z"
        fill="white"
        fillOpacity="0.18"
      />
      <path
        d="M42.1571 9.83713C42.9035 9.83713 43.5085 9.23208 43.5085 8.48571C43.5085 7.73933 42.9035 7.13428 42.1571 7.13428C41.4107 7.13428 40.8057 7.73933 40.8057 8.48571C40.8057 9.23208 41.4107 9.83713 42.1571 9.83713Z"
        fill="#77B7FF"
        strokeWidth="0.66"
        stroke="white"
      />
      <defs>
        <linearGradient
          id={`${id}-trail`}
          x1="0.0429688"
          y1="7.54297"
          x2="33.3573"
          y2="7.54297"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#71B7FF" stopOpacity="0.18" />
          <stop offset="1" stopColor="#51ABFF" />
        </linearGradient>
      </defs>
    </svg>
  )
}

export const FileTreeColorful = (props: SVGProps<SVGSVGElement>) => {
  const id = useId()
  return (
    <svg width="49" height="49" viewBox="0 0 49 49" fill="none" xmlns="http://www.w3.org/2000/svg" {...props}>
      <g filter={`url(#${id}-shadow)`}>
        <path
          d="M35.3716 1.71411H12.743C7.53577 1.71411 3.31445 5.93543 3.31445 11.1427V33.7713C3.31445 38.9785 7.53577 43.1998 12.743 43.1998H35.3716C40.5789 43.1998 44.8002 38.9785 44.8002 33.7713V11.1427C44.8002 5.93543 40.5789 1.71411 35.3716 1.71411Z"
          fill={`url(#${id}-background)`}
          strokeWidth="0.628571"
          stroke="white"
        />
        <path
          d="M14.6284 16.1714V30C14.6284 32.9333 16.0951 34.4 19.0284 34.4H25.3141M14.6284 18.0571C14.6284 20.9904 15.8856 22.4571 18.3998 22.4571H25.3141"
          strokeWidth="2.2"
          strokeLinecap="round"
          stroke="white"
        />
        <path
          d="M14.6284 15.8569V29.3712C14.6284 32.3046 16.0951 33.7712 19.0284 33.7712H25.3141M14.6284 17.4284C14.6284 20.3617 15.8856 21.8284 18.3998 21.8284H25.3141"
          strokeWidth="0.942857"
          strokeLinecap="round"
          stroke="#62AFFF"
        />
        <path
          d="M8.65723 14.9143V7.99997C8.65723 6.74283 9.2858 6.11426 10.5429 6.11426H12.7429C13.581 6.11426 14.3144 6.53331 14.9429 7.3714H20.9144C22.1715 7.3714 22.8001 8.10473 22.8001 9.5714V14.9143H8.65723Z"
          fill="#0EB8F9"
        />
        <path
          d="M21.2287 8.62842H10.2287C9.36078 8.62842 8.65723 9.33197 8.65723 10.1998V14.9141C8.65723 15.782 9.36078 16.4856 10.2287 16.4856H21.2287C22.0965 16.4856 22.8001 15.782 22.8001 14.9141V10.1998C22.8001 9.33197 22.0965 8.62842 21.2287 8.62842Z"
          fill={`url(#${id}-folder)`}
          strokeWidth="0.314286"
          stroke="#49C5F9"
        />
        <path
          d="M25.9429 24.657V18.3713C25.9429 17.1142 26.5714 16.4856 27.8286 16.4856H33.1714L36.9429 20.257V24.657C36.9429 25.9142 36.3143 26.5427 35.0572 26.5427H27.8286C26.5714 26.5427 25.9429 25.9142 25.9429 24.657Z"
          fill={`url(#${id}-firstFile)`}
          strokeWidth="0.408571"
          stroke="#23ACFF"
        />
        <path
          d="M32.8569 16.4856V18.9999C32.8569 20.0475 33.4855 20.5713 34.7426 20.5713H36.9426"
          fill="white"
          fillOpacity="0.4"
          strokeWidth="0.471429"
          stroke="white"
        />
        <path
          d="M28.457 21.8284H33.7999M28.457 23.7141H33.1713"
          strokeWidth="0.848571"
          strokeLinecap="round"
          stroke="white"
        />
        <path
          d="M25.9429 36.9141V30.6284C25.9429 29.3712 26.5714 28.7427 27.8286 28.7427H33.1714L36.9429 32.5141V36.9141C36.9429 38.1712 36.3143 38.7998 35.0572 38.7998H27.8286C26.5714 38.7998 25.9429 38.1712 25.9429 36.9141Z"
          fill={`url(#${id}-secondFile)`}
          strokeWidth="0.408571"
          stroke="#799EFE"
        />
        <path
          d="M32.8569 28.7427V31.257C32.8569 32.3046 33.4855 32.8284 34.7426 32.8284H36.9426"
          fill="white"
          fillOpacity="0.4"
          strokeWidth="0.471429"
          stroke="white"
        />
        <path
          d="M28.457 34.0854H33.7999M28.457 35.9712H33.1713"
          strokeWidth="0.848571"
          strokeLinecap="round"
          stroke="white"
        />
      </g>
      <defs>
        <filter
          id={`${id}-shadow`}
          x="-0.942871"
          y="-0.942969"
          width="50"
          height="50"
          filterUnits="userSpaceOnUse"
          colorInterpolationFilters="sRGB"
        >
          <feFlood floodOpacity="0" result="BackgroundImageFix" />
          <feColorMatrix
            in="SourceAlpha"
            type="matrix"
            values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 127 0"
            result="hardAlpha"
          />
          <feOffset dy="1.6" />
          <feGaussianBlur stdDeviation="1.5" />
          <feColorMatrix type="matrix" values="0 0 0 0 0.09 0 0 0 0 0.25 0 0 0 0 0.45 0 0 0 0.22 0" />
          <feBlend mode="normal" in2="BackgroundImageFix" result="effect1_dropShadow_159450_31873" />
          <feBlend mode="normal" in="SourceGraphic" in2="effect1_dropShadow_159450_31873" result="shape" />
        </filter>
        <linearGradient
          id={`${id}-background`}
          x1="3.31445"
          y1="1.71411"
          x2="14.9305"
          y2="43.1998"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="white" />
          <stop offset="1" stopColor="#E3EDFE" />
        </linearGradient>
        <linearGradient
          id={`${id}-folder`}
          x1="8.65723"
          y1="8.62842"
          x2="8.65723"
          y2="16.4856"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#8FE8FF" />
          <stop offset="1" stopColor="#00A8F5" />
        </linearGradient>
        <linearGradient
          id={`${id}-firstFile`}
          x1="25.9429"
          y1="16.4856"
          x2="25.9429"
          y2="26.5427"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#8FE8FF" />
          <stop offset="1" stopColor="#00A8F5" />
        </linearGradient>
        <linearGradient
          id={`${id}-secondFile`}
          x1="25.9429"
          y1="28.7427"
          x2="29.7061"
          y2="39.0327"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#B0D0FF" />
          <stop offset="1" stopColor="#7598FF" />
        </linearGradient>
      </defs>
    </svg>
  )
}
