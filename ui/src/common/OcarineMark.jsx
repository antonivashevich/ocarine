import React, { useRef } from 'react'

let nextMarkId = 0

export default function OcarineMark({
  className = '',
  size = 32,
  label,
  ...props
}) {
  const clipId = useRef(`oc-mark-clip-${++nextMarkId}`).current
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      width={size}
      height={size}
      className={className}
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
      {...props}
    >
      <defs>
        <clipPath id={clipId}>
          <circle cx="16" cy="16" r="9.3" />
        </clipPath>
      </defs>
      <rect width="32" height="32" rx="8" fill="#0B0B0F" />
      <circle cx="16" cy="16" r="10" fill="#190e38" />
      <g clipPath={`url(#${clipId})`} fill="none" strokeLinecap="round">
        <path
          d="M5.5 16c2.6-4.5 7.9-4.5 10.5 0s7.9 4.5 10.5 0"
          stroke="#FAFAFA"
          strokeWidth="1.8"
        />
        <path
          d="M5.5 19.6c2.6-2.4 7.9-2.4 10.5 0s7.9 2.4 10.5 0"
          stroke="#A78BFA"
          strokeOpacity="0.72"
          strokeWidth="1.2"
        />
      </g>
      <circle
        cx="16"
        cy="16"
        r="10"
        fill="none"
        stroke="#A78BFA"
        strokeWidth="1.5"
      />
    </svg>
  )
}
