'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { signIn } from '@/services/auth';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true); setError('');
    try {
      await signIn(email, password);
      router.push('/gestor');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível entrar.');
    } finally { setLoading(false); }
  }

  return (
    <main className="shell narrow">
      <p className="eyebrow">Área do gestor</p>
      <h1>Entrar</h1>
      <p className="muted">Use o usuário criado em Authentication no Supabase.</p>
      <form className="card form" onSubmit={submit}>
        <label>E-mail<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label>Senha<input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {error ? <p className="error">{error}</p> : null}
        <button className="button" disabled={loading}>{loading ? 'Entrando…' : 'Entrar'}</button>
      </form>
    </main>
  );
}
