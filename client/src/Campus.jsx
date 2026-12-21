// Layered campus illustration shared by the welcome panel and sign-in page.
const range = (n) => Array.from({ length: n }, (_, i) => i)
function Tree({ x, y, s = 1, color = '#6b60c9' }) {
  return (
    <g transform={'translate(' + x + ' ' + y + ') scale(' + s + ')'}>
      <path d="M0 0C-32 0 -13 -62 0 -62S30 0 0 0" fill={color} />
      <path d="M0 12V-40M0 -16l10 -12M0 -7l-8 -12" stroke="#413988" strokeWidth="1.8" fill="none" />
    </g>
  )
}
function Wing({ x }) {
  return (
    <g transform={'translate(' + x + ' 0)'}>
      <path d="M0 159h132v94H0z" fill="#b3aff8" />
      <path d="M-4 157h140v7H-4zm0 78h140v15H-4z" fill="#7b71d8" />
      <path d="M-4 157l21 -19h103l17 19" fill="#5c53b5" />
      <path d="M-5 164h142v4H-5zm0 36h142v4H-5z" fill="#ebeaff" />
      {range(6).map((i) => (
        <g key={i} transform={'translate(' + (8 + i * 21) + ' 0)'}>
          <path d="M0 175h11v18H0zm0 34h11v19H0z" fill="#655db5" />
          <path d="M5 175v18m0 16v19" stroke="#c6c3ff" strokeWidth="1.3" />
        </g>
      ))}
    </g>
  )
}
export default function Campus() {
  return (
    <svg aria-hidden="true" className="campus" viewBox="0 0 600 280" fill="none">
      <circle cx="340" cy="169" r="151" fill="#fff" opacity=".28" />
      <circle cx="473" cy="82" r="36" fill="#ffcf80" />
      <path
        fill="#fff"
        opacity=".85"
        d="M71 100q0-13 21-13c1-31 45-33 49-4q28-3 30 17zm333-7q1-11 17-11c3-21 32-22 36-1q21-2 22 12zM180 52q1-8 12-8c2-15 23-15 26-1q14-2 15 9z"
      />
      <path
        stroke="#7166ba"
        strokeWidth="2.3"
        strokeLinecap="round"
        d="M160 115q8-2 12 5 1-7 10-10m188-69q7-2 11 5 2-8 9-8m-7 22q6-2 9 3 1-5 6-6"
      />
      <path d="M0 240Q90 130 207 189T440 173T630 153V280H0" fill="#c3befd" />
      {range(14).map((i) => (
        <circle key={i} cx={70 + i * 42} cy={220 + (i % 3) * 8} r={40 - (i % 4) * 3} fill="#aaa4f4" />
      ))}
      <Tree x={112} y={233} s={1.62} color="#9086e6" />
      <Tree x={502} y={221} s={1.82} color="#877ddb" />
      <Wing x={121} />
      <Wing x={359} />
      <path fill="#6c60c4" d="M229 123h156v126H229z" />
      <path d="M306 65V14" stroke="#504598" strokeWidth="3" />
      <path d="M307 16q17 8 40 2l-11 10 11 11q-23 5-40-3" fill="#f29361" />
      <path d="M277 98v-9a29 29 0 0 1 58 0v9" fill="#766ad3" />
      <path d="M306 60q-17 9-17 37m17-37q17 10 17 37" stroke="#a79ef6" strokeWidth="3" />
      <path d="M277 93h58v36h-58z" fill="#edeaff" />
      <path d="M271 90h70v6h-70" fill="#473f8c" />
      {range(5).map((i) => (
        <rect key={i} x={283 + i * 10} y="100" width="6" height="18" rx="3" fill="#8d84e1" />
      ))}
      <path d="M214 155l92-49 92 49v7H214z" fill="#51479d" />
      <path d="M215 160l91-46 91 46v9H215z" fill="#f9f7ff" />
      <path d="M237 156l69-35 69 35Z" fill="#b7b2f7" />
      <circle cx="306" cy="142" r="12" fill="white" stroke="#766cd0" strokeWidth="2.5" />
      <path d="M306 134v8l5 3" stroke="#5348a4" strokeWidth="2" />
      <path d="M225 168h162v74H225z" fill="#9991e9" />
      <path d="M288 243v-37a18 18 0 0 1 36 0v37m-82 0v-48h15v48m98 0v-48h15v48" fill="#49418e" />
      {[229, 261, 277, 335, 351, 383].map((x) => (
        <g key={x} transform={'translate(' + x + ' 0)'}>
          <path d="M-5 174H5l1 62H-6Z" fill="#fcfbff" />
          <path d="M2 174H5l1 62H2" fill="#cdcaff" />
          <path d="M-7 169H7v6H-7zm0 65H7v6H-7z" fill="#e7e5ff" />
        </g>
      ))}
      <path d="M216 240h180v6h9v6h9v8H198v-8h9v-6h9" fill="#f7f5ff" />
      <path d="M216 246h180m-190 6h200" stroke="#b9b3ec" strokeWidth="2" />
      <path d="M10 268q145-34 295-8 131-25 315-7v37H0z" fill="#8276d8" />
      <path d="M279 259h54l65 21H216" fill="#e3dcfa" />
      <Tree x={157} y={249} s={1.28} />
      <Tree x={84} y={251} s={1.18} color="#736bd5" />
      <Tree x={471} y={245} s={1.1} />
      <Tree x={535} y={262} s={1.84} color="#5d53b5" />
      <path
        fill="#594fa6"
        d="M0 280q11-24 52-19 13-40 49-12 45-16 52 13 28-13 54 18zm414 0q24-32 52-19 11-29 40-14 46-11 44 10 27-23 63-7v30"
      />
    </svg>
  )
}
