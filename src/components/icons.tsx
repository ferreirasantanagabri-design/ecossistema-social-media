// Ícones outline no espírito Lucide (mesma linha do Ecossistema interno).
const PATHS: Record<string, React.ReactNode> = {
  sparkles: (<><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" /><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z" /></>),
  home: (<><path d="M3 10.5L12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /><path d="M9 21v-6h6v6" /></>),
  users: (<><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.8-3.2 3.4-5 6.5-5s5.7 1.8 6.5 5" /><path d="M16 5.2a3.5 3.5 0 0 1 0 5.9M17.8 15.4c2 .7 3.3 2.2 3.7 4.6" /></>),
  calendar: (<><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>),
  clipboard: (<><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4a3 3 0 0 1 6 0" /><path d="M9 13l2 2 4-4" /></>),
  folder: (<><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z" /><circle cx="12" cy="14" r="2" /><path d="M12 16v2" /></>),
  chart: (<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>),
  refresh: (<><path d="M21 12a9 9 0 1 1-2.6-6.3" /><path d="M21 3v6h-6" /></>),
  repeat: (<><path d="M17 2.5 21 6.5l-4 4" /><path d="M3 12.5v-1a5 5 0 0 1 5-5h13" /><path d="M7 21.5 3 17.5l4-4" /><path d="M21 11.5v1a5 5 0 0 1-5 5H3" /></>),
  workflow: (<><rect x="3" y="3" width="7" height="7" rx="2" /><rect x="14" y="14" width="7" height="7" rx="2" /><path d="M10 6.5h6a2 2 0 0 1 2 2V14M14 17.5H8a2 2 0 0 1-2-2V10" /></>),
  search: (<><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>),
  eye: (<><path d="M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7z" /><circle cx="12" cy="12" r="3" /></>),
  moon: (<path d="M20 13.5A8.5 8.5 0 1 1 10.5 4a7 7 0 0 0 9.5 9.5z" />),
  sun: (<><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>),
  plus: (<path d="M12 5v14M5 12h14" />),
  chevron: (<path d="M6 9l6 6 6-6" />),
  chevronLeft: (<path d="M15 5l-7 7 7 7" />),
  chevronRight: (<path d="M9 5l7 7-7 7" />),
  x: (<path d="M6 6l12 12M18 6L6 18" />),
  zap: (<path d="M13 2L4.5 13.5H11L9.5 22 19 10h-6.5L13 2z" />),
  check: (<path d="M4 12.5l5 5L20 6.5" />),
  pipette: (<><path d="m2 22 1.5-4.5L15 6l3 3L6.5 20.5 2 22z" /><path d="m14 4 2.5-2.5a2.1 2.1 0 0 1 3 3L17 7" /><path d="m13 7 4 4" /></>),
  pencil: (<><path d="M17 3l4 4L8 20l-5 1 1-5L17 3z" /></>),
  copy: (<><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></>),
  trash: (<><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" /></>),
  panel: (<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></>),
  more: (<><circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none" /></>),
  briefcase: (<><rect x="3" y="8" width="18" height="12" rx="2" /><path d="M9 8V6a3 3 0 0 1 3-3v0a3 3 0 0 1 3 3v2M3 13h18" /></>),
  heart: (<path d="M12 20.5S3.5 15.5 3.5 9.3A4.8 4.8 0 0 1 12 6a4.8 4.8 0 0 1 8.5 3.3c0 6.2-8.5 11.2-8.5 11.2z" />),
  message: (<path d="M21 12a8 8 0 0 1-8 8H4l2.3-2.9A8 8 0 1 1 21 12z" />),
  send: (<><path d="M21 3L10.5 13.5M21 3l-6.8 18-3.7-7.5L3 9.8 21 3z" /></>),
  download: (<><path d="M12 3v12" /><path d="m7 10 5 5 5-5" /><path d="M4 21h16" /></>),
  printer: (<><path d="M7 8V3h10v5" /><rect x="4" y="8" width="16" height="8" rx="2" /><path d="M7 13h10v8H7z" /></>),
  link: (<><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1.5 1.5" /><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7L12.5 18.5" /></>),
  list: (<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01" />),
  kanban: (<><rect x="3" y="4" width="5.5" height="16" rx="1.5" /><rect x="9.5" y="4" width="5.5" height="10" rx="1.5" /><rect x="16" y="4" width="5" height="13" rx="1.5" /></>),
  logout: (<><path d="M9 21H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3M16 17l5-5-5-5M21 12H9" /></>),
  pin: (<><path d="M12 21s-7-5.6-7-11a7 7 0 0 1 14 0c0 5.4-7 11-7 11z" /><circle cx="12" cy="10" r="2.6" /></>),
  smartphone: (<><rect x="7" y="2.5" width="10" height="19" rx="2.5" /><path d="M11 18.5h2" /></>),
  tablet: (<><rect x="5" y="2.5" width="14" height="19" rx="2.5" /><path d="M11 18.5h2" /></>),
  monitor: (<><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M9 20h6M12 16v4" /></>),
  bell: (<><path d="M18 9a6 6 0 1 0-12 0c0 6-2.5 7-2.5 7h17S18 15 18 9z" /><path d="M10 20a2.2 2.2 0 0 0 4 0" /></>),
  /* engrenagem clássica (cog) — inconfundível e distinta do sol do tema */
  settings: (<><circle cx="12" cy="12" r="3" /><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" /></>),
  upload: (<><path d="M12 16V4M6.5 9.5L12 4l5.5 5.5" /><path d="M4 20h16" /></>),
  database: (<><ellipse cx="12" cy="5.5" rx="8" ry="3" /><path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13" /><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></>),
  image: (<><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.8" /><path d="M21 16l-5-5-9 9" /></>),
  /* marcas das redes, desenhadas na mesma linha outline (sem assets externos) */
  instagram: (<><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.2" cy="6.8" r="1.1" fill="currentColor" stroke="none" /></>),
  tiktok: (<><path d="M14 4v10.5a4 4 0 1 1-3.2-3.9" /><path d="M14 4c.4 2.6 2.2 4.4 5 4.8" /></>),
  linkedin: (<><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M8 11v5M8 8v.01M12 16v-3a2.5 2.5 0 0 1 5 0v3" /></>),
  youtube: (<><rect x="2.5" y="6" width="19" height="12" rx="3.5" /><path d="M10.5 9.8v4.4l4-2.2z" fill="currentColor" stroke="none" /></>),
  facebook: (<path d="M14.5 21v-7h2.6l.5-3.2h-3.1V8.6c0-.9.4-1.6 1.7-1.6h1.6V4.2c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4v2.7H8.7V14h2.7v7" />),
  shorts: (<><rect x="7" y="2.5" width="10" height="19" rx="5" /><path d="M10.6 9.4v5.2l4.4-2.6z" fill="currentColor" stroke="none" /></>),
  /* G oficial do Google, colorido e reconhecível (Google / Gmail) */
  google: (<>
    <path fill="#4285F4" stroke="none" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
    <path fill="#34A853" stroke="none" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A11.99 11.99 0 0 0 12 24z" />
    <path fill="#FBBC05" stroke="none" d="M5.27 14.29A7.2 7.2 0 0 1 4.89 12c0-.8.14-1.57.38-2.29V6.62H1.29a12 12 0 0 0 0 10.76l3.98-3.09z" />
    <path fill="#EA4335" stroke="none" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42A11.98 11.98 0 0 0 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75z" />
  </>),
  globe: (<><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>),
  bookmark: (<path d="M6 3.5h12V21l-6-4.2L6 21z" />),
  share: (<><circle cx="6" cy="12" r="2.6" /><circle cx="17.5" cy="5.5" r="2.6" /><circle cx="17.5" cy="18.5" r="2.6" /><path d="M8.3 10.8l6.9-4M8.3 13.2l6.9 4" /></>),
  /* seta curva de compartilhar do Stories do TikTok */
  shareArrow: (<><path d="M13.5 4.5L20 11l-6.5 6.5v-4.2C8.7 13.3 5.4 15 3.5 19c.2-6.2 3.6-9.9 10-10.4V4.5z" /></>),
  thumbsUp: (<path d="M7 21H4a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h3m0 10V11l4.2-7.2c1.6 0 2.8 1.2 2.8 2.8L13.4 10H20a2 2 0 0 1 2 2.4l-1.2 6.4A2 2 0 0 1 18.8 20H7" />),
  thumbsDown: (<path d="M17 3h3a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1h-3m0-10v10l-4.2 7.2c-1.6 0-2.8-1.2-2.8-2.8L10.6 14H4a2 2 0 0 1-2-2.4l1.2-6.4A2 2 0 0 1 5.2 4H17" />),
  play: (<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none" />),
  volume: (<><path d="M4 9.5v5h3.5L12 19V5L7.5 9.5H4z" /><path d="M15.5 9a4.4 4.4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" /></>),
  volumeX: (<><path d="M4 9.5v5h3.5L12 19V5L7.5 9.5H4z" /><path d="M16 9.5l5 5M21 9.5l-5 5" /></>),
  expand: (<><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></>),
  music: (<><path d="M9 18V6l10-2v11" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="16.5" cy="15" r="2.5" /></>),
  fileText: (<><path d="M6 2.5h8L19.5 8v13.5h-13.5z" /><path d="M13.5 2.5V8h6M9 13h6M9 17h6" /></>),
  /* Contratos = documento assinado (caneta sobre a linha); Orçamentos =
     calculadora — inconfundíveis um do outro na sidebar */
  signature: (<><path d="M4 20h16" /><path d="M5.5 16.5c2-4.5 3.5-6 4.5-5.2.8.7-.3 3.4.7 3.6 1.2.2 2.3-3.4 3.8-3.2 1 .1.4 2.4 1.7 2.6.9.1 1.8-1 2.8-1.8" /><path d="M17.5 3.5l3 3L14 13l-3.6.6L11 10z" /></>),
  calculator: (<><rect x="5" y="2.5" width="14" height="19" rx="2" /><path d="M8.5 6.5h7" /><path d="M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 14.5h.01M12 14.5h.01M15.5 14.5h.01M8.5 18h.01M12 18h.01M15.5 18h.01" /></>),
  camera: (<><path d="M4 8h3l2-2.5h6L17 8h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" /><circle cx="12" cy="14" r="3.6" /><circle cx="18.2" cy="11" r="0.6" fill="currentColor" stroke="none" /></>),
  clapper: (<><path d="M3 10.5h18V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><path d="M3.6 6.2L20 3.4l.7 4L4.3 10.2z" /><path d="M8 5.4l2.2 3.4M13 4.6l2.2 3.4M18 3.8l2 3.2" /></>),
  receipt: (<><path d="M5 2.5h14V21l-2.3-1.6L14.4 21l-2.4-1.6L9.6 21l-2.3-1.6L5 21z" /><path d="M8.5 7.5h7M8.5 11.5h7M8.5 15.5h4" /></>),
  /* Senhas e Acessos: cadeado do menu, chave do 'Outro', envelope do
     e-mail e olho cortado pra ocultar a senha revelada */ 
  lock: (<><rect x="4.5" y="10.5" width="15" height="10" rx="2" /><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5" /><circle cx="12" cy="15.5" r="1.6" /></>),
  key: (<><circle cx="8" cy="15.5" r="4.5" /><path d="M11.2 12.3L20 3.5M16.5 7l3 3M13.8 9.7l2.2 2.2" /></>),
  mail: (<><rect x="3" y="5.5" width="18" height="13" rx="2" /><path d="M3.5 7l8.5 6 8.5-6" /></>),
  eyeOff: (<><path d="M4 4l16 16" /><path d="M10.6 6.1A9.8 9.8 0 0 1 12 6c6 0 9.5 6 9.5 6a17.6 17.6 0 0 1-3.2 3.7M6.6 8A16.9 16.9 0 0 0 2.5 12S6 18 12 18c1.5 0 2.9-.4 4.1-1" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></>),
};

export default function Icon({ name, size = 20 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
      style={{ flex: 'none', display: 'block' }}>
      {PATHS[name] ?? PATHS.sparkles}
    </svg>
  );
}
