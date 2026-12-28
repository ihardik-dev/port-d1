// Hand-drawn landmarks in the opening poster. Coordinates are local to the skyline.
export function DelhiArt() {
  return (
    <g fill="var(--paper)" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round">
      <circle cx="280" cy="170" r="126" fill="var(--sun)" stroke="none" />
      <g fill="none" strokeLinecap="round" strokeWidth="2.5">
        <path d="M60 92q12 -3 17 6q4 -11 15 -12 M109 67q8 -2 13 5q3 -8 10 -9 M419 104q10 0 14 8q4 -9 14 -10" />
      </g>
      <g stroke="none" fill="currentColor" opacity=".12">
        {Array.from({ length: 39 }, (_, i) => (
          <rect key={i} x={i * 14} y={332 - ((i * 31) % 53)} width="16" height={31 + ((i * 31) % 53)} />
        ))}
        <path d="M32 325v-74h22v-8h9v8h17v74m286 0v-103h21v-7h12v7h7v103" />
      </g>
      {/* Qutub Minar */}
      <g transform="translate(104 0)">
        <path d="M-22 360L-6 134H6L22 360Z" />
        {[-1, 0, 1].map((i) => (
          <path key={i} d={`M${i * 3} 136 L${i * 13} 360`} />
        ))}
        {[139, 166, 199, 240, 294].map((y, i) => (
          <g key={y} transform={`translate(0 ${y}) scale(${1 + i * 0.31})`}>
            <path d="M-10 0h20l-3 5H-7Z M-11 -3h22v3h-22Z" />
          </g>
        ))}
      </g>
      {/* India Gate */}
      <g transform="translate(260 0)">
        <path d="M-103 364v-20h7V211l-7 -11v-9h12v-13h16v-36H75v36h16v13h12v9l-7 11v133h7v20H48v-83a48 48 0 0 0 -96 0v83Z" />
        <path d="M-73 142v-9h146v9zM-50 133v-8H50v8M-11 125l-8 -8h38l-8 8M-75 178H75M-93 191H93M-103 201h206M-96 211H96" />
        <path d="M-57 361v-80a57 57 0 0 1 114 0v80 M-48 284h-11v-8h12m95 8h11v-8H47M-6 223h12l-2 15h-8Z" />
        <text
          stroke="none"
          fill="currentColor"
          fontFamily="serif"
          fontSize="16"
          letterSpacing="4"
          textAnchor="middle"
          y="166"
        >
          INDIA
        </text>
        {[-1, 1].map((side) => (
          <g key={side} transform={`scale(${side} 1)`}>
            <path d="M64 211v133H94V211M70 213v123h17V213M56 345h44M55 351h46M46 152h20v17H46Z" />
            <circle cx="50" cy="228" r="6" />
            {Array.from({ length: 12 }, (_, i) => (
              <path key={i} d={`M72 ${225 + i * 9}h13`} strokeWidth=".8" />
            ))}
          </g>
        ))}
      </g>
      <g transform="translate(444 0)">
        <path d="M-69 363v-67h138v67M-49 295v-12h98v12M-42 282q-8 -36 42 -58q50 22 42 58Z M0 224v-18" />
        <path d="M-33 282q-4 -40 33 -58q-19 26 -16 58 M33 282q4 -40 -33 -58q19 26 16 58" />
        {[-50, -30, -10, 10, 30, 50].map((x) => (
          <path key={x} d={`M${x - 5} 350v-35q5 -14 10 0v35`} />
        ))}
      </g>
      {[12, 40, 70, 136, 379, 403, 502, 530].map((x, i) => (
        <g key={x} transform={`translate(${x} ${335 + (i % 3) * 6})`}>
          <circle r={21 - (i % 3) * 4} />
          <path d="M0 35v-38m0 13l-8 -8m8 12l9 -9" />
        </g>
      ))}
      <path d="M0 363h550v57H0Z" stroke="none" />
      <path d="M0 363h550" />
    </g>
  )
}

export function Express() {
  return (
    <g stroke="currentColor" strokeWidth="1.8" fill="var(--paper)">
      {[0, 134, 268].map((i) => (
        <g key={i} transform={`translate(${i},0)`}>
          <path d="M5 0h120l5 -7v-28q0 -6 -7 -6H17Q8 -41 5 -30L-1 -9Z" />
          <path d="M6 -9h124" stroke="#ce3039" strokeWidth="4" />
          <path d="M12 -33h105v17H7Z" fill="currentColor" />
          {[28, 88].map((x) => (
            <g key={x}>
              <rect x={x} y="-36" width="20" height="34" />
              <path d={`M${x + 10} -36v34`} />
              <rect x={x + 3} y="-32" width="4" height="13" fill="currentColor" />
              <rect x={x + 13} y="-32" width="4" height="13" fill="currentColor" />
            </g>
          ))}
          <path d="M52 -36v20m18 -20v20m14 -20v20" stroke="var(--paper)" />
          <path d="M12 1h27m55 0h23M43 -44h47" strokeWidth="5" />
        </g>
      ))}
    </g>
  )
}
