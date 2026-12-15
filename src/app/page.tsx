import Link from 'next/link';
import Icon from '@/components/icons';

const MODULES = [
  ['users', 'CRM & Onboarding', 'Clientes, leads, onboarding, briefing e brandbook em um só lugar.'],
  ['calendar', 'Central de Planejamento', 'Calendário, kanban e lista, do roteiro à publicação.'],
  ['clipboard', 'Link Mágico', 'Cliente aprova pelo celular, sem senha, direto do WhatsApp.'],
  ['folder', 'Cofre Criativo', 'Artes, referências, logos e prompts de IA por cliente.'],
  ['chart', 'Métricas & Relatórios', 'Dashboard mensal e resumo executivo prontos para apresentar.'],
  ['workflow', 'Motor de Automações', 'Regras Se → Então que disparam nas mudanças do fluxo.'],
];
export default function HomePage() {
  return (
    <main className="hero">
      <div className="hero-inner">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="brand"><span className="brand-logos-themed" role="img" aria-label="Kaules Marketing"><span className="brand-logo logo-on-dark" /><span className="brand-logo logo-on-light" /></span></div>
          <Link className="button secondary small" href="/login">Entrar</Link>
        </div>
        <div style={{ marginTop: 'clamp(2.5rem,8vw,5rem)' }} className="reveal">
          <p className="eyebrow">Gestão completa para social media</p>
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
              <span className="auto-icon"><Icon name={icon} size={20} /></span>
              <h3 style={{ marginTop: '.6rem' }}>{title}</h3>
              <small>{text}</small>
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}
