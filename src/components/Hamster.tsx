// 共用同一套手绘路径，图标和插画均可离线渲染。
function Face() {
  return (
    <g stroke="#55321f" strokeWidth="3.3" strokeLinejoin="round" strokeLinecap="round">
      <circle cx="25" cy="21" r="15" fill="#ed9e43" />
      <circle cx="85" cy="21" r="15" fill="#ed9e43" />
      <g stroke="none" fill="#ffbb91"><circle cx="25" cy="21" r="9" /><circle cx="85" cy="21" r="9" /></g>
      <path fill="#f7b553" d="M11 42C17 1 90-3 99 41C116 63 98 87 56 87S-5 66 11 42Z" />
      <path fill="#fff8e4" stroke="none" d="M7 57Q11 45 27 49C44 53 44 39 55 39S66 53 83 49Q99 45 103 57Q103 85 55 85T7 57" />
      <g stroke="none" fill="#502c1c">
        <ellipse cx="30" cy="42" rx="5.4" ry="6.5" /><ellipse cx="80" cy="42" rx="5.4" ry="6.5" />
        <circle cx="28.5" cy="39.5" r="1.8" fill="white" /><circle cx="78.5" cy="39.5" r="1.8" fill="white" />
        <ellipse cx="20" cy="53" rx="8" ry="4.5" fill="#ffa38b" /><ellipse cx="90" cy="53" rx="8" ry="4.5" fill="#ffa38b" />
        <path d="M51 46Q55 43 59 46Q59 49 55 51Q51 49 51 46" />
      </g>
      <path d="M48 52Q50 58 55 53Q60 58 62 52M55 49V53" fill="none" strokeWidth="2.6" />
      <path d="M44 18l3 5m7-6 1 5m8-4-2 5" stroke="#db8732" strokeWidth="3" />
    </g>
  )
}

export function HamsterFace() {
  return <svg viewBox="0 0 110 92" aria-hidden="true"><Face /></svg>
}

export function HamsterArt() {
  return (
    <svg viewBox="0 0 212 182" className="hamster-art" aria-hidden="true">
      <defs>
        <g id="coin" stroke="#8e531c" strokeWidth="2.2">
          <rect width="39" height="12" rx="5" fill="#f7a72e" />
          <path d="M9 7v4m6-4v4m16-4v4" stroke="#cf751b" />
          <ellipse cx="19.5" cy="3" rx="19.5" ry="4.6" fill="#ffdc6a" />
          <path d="M6 3q6-2 15-2" stroke="#fff8b0" fill="none" strokeLinecap="round" />
        </g>
        <path id="sparkle" d="M0-10Q2-2 9 0Q2 2 0 10Q-2 2-9 0Q-2-2 0-10" />
      </defs>
      <ellipse cx="110" cy="157" rx="94" ry="11" fill="#cf7631" opacity=".18" />
      <g fill="#fffdf0"><use href="#sparkle" x="53" y="40" /><use href="#sparkle" x="180" y="60" /></g>
      <g fill="#e09323"><use href="#sparkle" x="21" y="91" /><use href="#sparkle" x="158" y="20" />
        <circle cx="36" cy="63" r="2.8" /><circle cx="192" cy="87" r="3" />
      </g>
      <g fill="#91ad57" stroke="#526832" strokeWidth="2.3" strokeLinejoin="round">
        <path d="M50 145Q39 119 12 116Q14 141 50 145Z" />
        <path d="M50 145Q24 106 51 90Q64 108 50 145Z" fill="#b2c665" />
        <path d="M102 34Q98 13 81 9Q79 27 102 31Q119 30 123 6Q102 10 102 34Z" />
      </g>
      <g stroke="#55321f" strokeWidth="3" fill="#f6ae49">
        <path d="M65 91Q48 121 58 143Q65 159 111 157Q162 159 163 137Q165 111 146 88Z" />
        <ellipse cx="111" cy="128" rx="38" ry="26" fill="#fff8e4" stroke="none" />
        <ellipse cx="79" cy="150" rx="13" ry="7" fill="#ffc19a" />
        <ellipse cx="141" cy="150" rx="13" ry="7" fill="#ffc19a" />
      </g>
      <g transform="translate(50 23) rotate(-6 55 49) scale(1.05)"><Face /></g>
      <g transform="translate(109 120) rotate(-10)">
        <circle r="30" fill="#ffca39" stroke="#673b1c" strokeWidth="3" />
        <circle r="23" fill="#ffdb65" stroke="#df8d1f" strokeWidth="2.5" />
        <path d="M-15-21Q-7-27 2-26" fill="none" stroke="#fff8b6" strokeWidth="3" strokeLinecap="round" />
        <path d="M-10-12 0 1 10-12M-9 0H9M-9 7H9M0 1V14" fill="none" stroke="#ba6815" strokeWidth="4.5" strokeLinecap="round" />
      </g>
      <g fill="#fff0ce" stroke="#55321f" strokeWidth="2.8">
        <ellipse transform="translate(78 114) rotate(-34)" rx="8" ry="11" />
        <ellipse transform="translate(139 110) rotate(32)" rx="8" ry="11" />
      </g>
      <use href="#coin" x="25" y="146" /><use href="#coin" x="153" y="145" />
      <use href="#coin" x="155" y="134" /><use href="#coin" x="151" y="123" />
      <use href="#coin" x="154" y="112" /><use href="#sparkle" x="164" y="108" fill="#fffce9" />
    </svg>
  )
}
