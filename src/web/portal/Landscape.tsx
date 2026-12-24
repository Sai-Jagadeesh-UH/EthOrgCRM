export function Landscape() {
  return (
    <svg
      aria-hidden="true"
      className="art"
      viewBox="0 0 420 220"
      preserveAspectRatio="xMaxYMax slice"
    >
      <defs>
        <path
          id="pine"
          d="M0 0l-7 19 4-2-8 16 6-2-10 19h13v9h4v-9h13L5 31l6 2-8-16 4 2Z"
        />
        <linearGradient id="fade">
          <stop stopColor="#105654" />
          <stop offset=".55" stopColor="#105654" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle cx="313" cy="88" r="45" fill="#ffda91" />
      <path
        fill="#79b6a6"
        d="M0 180L150 120 209 81 248 107 277 96 310 118 390 64 420 80V220H0"
      />
      <path fill="#4a998c" d="M0 200L139 157 212 112 296 145 420 89V220H0" />
      <path fill="#277c73" d="M0 220L170 144Q220 123 289 167L420 115V220" />
      <path fill="#94c9b3" d="M230 167H420V220H170Z" />
      <path fill="#ffdf98" d="M287 171h53l-31 4 19 2-44 3 20-6Z" />
      <g fill="#104b49">
        <path d="M0 220V145Q140 124 284 191L211 220M420 143L254 220H420" />
        {Array.from({ length: 32 }, (_, i) => {
          const x = i < 18 ? 120 + i * 8 : 300 + (i - 18) * 9,
            s = 0.32 + ((i * 7) % 11) / 18 + (i > 26 ? 0.65 : 0);
          return (
            <use
              key={i}
              href="#pine"
              transform={`translate(${x} ${(i < 18 ? 146 + (x - 120) * 0.32 : 217 - (x - 300) * 0.52) - 47 * s}) scale(${s})`}
            />
          );
        })}
      </g>
      <path
        stroke="#d3eee0"
        fill="none"
        strokeWidth="2"
        d="M213 52q6-2 10 4 3-7 10-7m9-13q5 0 8 4 2-5 7-6"
      />
      <rect width="420" height="220" fill="url(#fade)" />
    </svg>
  );
}
