import React from 'react'

// Offset each latitude to keep the wave continuous around the sphere.
function latitude(index: number) {
  const angle = Math.PI * ((index + 1) / 73 - 0.5)
  const radius = Math.cos(angle)
  const height = Math.sin(angle)
  const points = []
  for (let step = 0; step < 144; step++) {
    const theta = (step * Math.PI) / 72
    const x = radius * Math.cos(theta)
    const z = radius * Math.sin(theta)
    const wave = radius ** 2 * Math.sin(3 * theta + 4 * height)
    const y = 0.91 * height + 0.41 * z + 0.125 * wave
    points.push((x * 132).toFixed(1) + ',' + (y * 132).toFixed(1))
  }
  return 'M' + points.join(' ') + 'Z'
}

const rings = Array.from({ length: 72 }, (_, i) => latitude(i))
const waves = Array.from(
  { length: 32 },
  (_, i) =>
    `M0 ${185 + i * 2} C160 ${110 - i * 2}, 195 ${390 - i * 3}, 410 ${220 - i * 2} S660 ${85 + i * 6}, 840 ${155 - i * 3}`,
)

export const PulseSphere = React.memo(function PulseSphere() {
  return (
    <div className="oc-sky" aria-hidden="true">
      <svg
        className="oc-waves"
        viewBox="0 0 840 340"
        preserveAspectRatio="none"
      >
        {waves.map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
      <svg className="oc-orb" viewBox="-170 -170 340 340">
        <defs>
          <radialGradient id="oc-depth" cx="38%" cy="35%" r="67%">
            <stop stopColor="#10072f" />
            <stop offset=".65" stopColor="#351179" />
            <stop offset=".89" stopColor="#8033f4" />
            <stop offset="1" stopColor="#f1bfff" />
          </radialGradient>
          <linearGradient id="oc-spectrum" x2="0.5" y2="1">
            <stop stopColor="#fff7ff" />
            <stop offset=".24" stopColor="#eb8aff" />
            <stop offset=".5" stopColor="#944bff" />
            <stop offset=".77" stopColor="#573aff" />
            <stop offset="1" stopColor="#9ccaff" />
          </linearGradient>
        </defs>
        <circle r="132" fill="url(#oc-depth)" />
        <g
          fill="none"
          stroke="url(#oc-spectrum)"
          strokeWidth=".8"
          transform="rotate(-27)"
        >
          {rings.map((d, i) => (
            <path key={i} d={d} />
          ))}
        </g>
      </svg>
    </div>
  )
})
