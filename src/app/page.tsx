import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="shell narrow">
      <p className="eyebrow">Ecossistema Social Media</p>
      <h1>Gestão e aprovação em um só lugar.</h1>
      <p className="muted">
        Área do gestor com login e portal público de aprovação por Link Mágico,
        sem senha para o cliente.
      </p>
      <div className="row">
        <Link className="button" href="/gestor">Abrir área do gestor</Link>
        <Link className="button secondary" href="/login">Entrar</Link>
      </div>
    </main>
  );
}
