import { ImageResponse } from 'next/og'

export const alt = 'Content Studio: social posts that only say what your source says'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'

// The share card: the studio mark, the promise, and the hand-off, drawn in the
// Lime palette without any template imagery.
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: 72,
          background: 'radial-gradient(900px 520px at 100% 100%, rgba(106,230,25,0.75), rgba(244,244,245,1) 70%)',
          color: '#111111',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
          <svg width="56" height="56" viewBox="0 0 32 32">
            <circle cx="16" cy="16" r="16" fill="#6ae619" />
            <path d="M9.5 11.5h13M9.5 16h9M9.5 20.5h5" stroke="#111" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="21.5" cy="20.5" r="2.1" fill="#111" />
          </svg>
          <span style={{ fontSize: 34, fontWeight: 700, letterSpacing: -1 }}>Content Studio</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          <span style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.02, letterSpacing: -3, maxWidth: 940 }}>
            Social posts that only say what your source says
          </span>
          <span style={{ fontSize: 30, color: '#3f444c', maxWidth: 900 }}>
            LinkedIn posts and X threads from your articles, PDFs and videos. Nothing goes out until you approve it.
          </span>
        </div>
        <div style={{ display: 'flex', gap: 14 }}>
          {['Web pages', 'PDFs', 'YouTube captions', 'Pasted text'].map((label) => (
            <span key={label} style={{ display: 'flex', padding: '10px 22px', borderRadius: 999, background: '#ffffff', border: '1px solid #e4e4e7', fontSize: 24 }}>
              {label}
            </span>
          ))}
          <span style={{ display: 'flex', padding: '10px 22px', borderRadius: 999, background: '#111111', color: '#ffffff', fontSize: 24 }}>Typefully</span>
        </div>
      </div>
    ),
    size,
  )
}
