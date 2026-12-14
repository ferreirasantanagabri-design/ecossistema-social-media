import Link from 'next/link';

const MODULES = [
  ['🏢', 'Agência & CRM', 'Clientes, leads, onboarding, briefing e brandbook em um só lugar.'],
  ['🗓️', 'Planejamento', 'Calendário, kanban arrastável e lista, do roteiro à publicação.'],
  ['✅', 'Link Mágico', 'Cliente aprova pelo celular, sem senha, direto do WhatsApp.'],
  ['🗄️', 'Cofre & prompts', 'Artes, referências, logos e prompts de IA por cliente.'],
  ['📊', 'Métricas', 'Dashboard mensal e resumo executivo prontos para apresentar.'],
  ['⚡', 'Automações', 'Regras Se → Então que disparam nas mudanças do fluxo.'],
];
export default function HomePage() {
  return (
    <main className="hero">
      <div className="hero-inner">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="brand"><span className="logo-mark">E</span>
            <div><strong>Ecossistema</strong><small>Social Media</small></div>
          </div>
          <Link className="button secondary small" href="/login">Entrar</Link>
        </div>
        <div style={{ marginTop: 'clamp(2.5rem,8vw,5rem)' }} className="reveal">
          <p className="eyebrow" style={{ color: '#9be7f5' }}>Gestão completa para social media</p>
          <h1>Clientes, conteúdo e aprovação em um só ecossistema.</h1>
          <p className="lead">
            Planeje o mês, produza com a equipe, envie o Link Mágico pelo WhatsApp e
            receba aprovação ou ajuste com comentário marcado na arte — tudo sincronizado.
          </p>
          <div className="row" style={{ marginTop: '1.6rem' }}>
            <Link className="button" href="/gestor">Abrir área do gestor →</Link>
            <Link className="button secondary" href="/login">Entrar com minha conta</Link>
          </div>
        </div>
        <section className="hero-grid" aria-label="Módulos do sistema">
          {MODULES.map(([icon, title, text]) => (
            <article className="hero-card reveal" key={title}>
              <div style={{ fontSize: '1.6rem' }}>{icon}</div>
              <h3 style={{ marginTop: '.6rem' }}>{title}</h3>
              <small>{text}</small>
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}
