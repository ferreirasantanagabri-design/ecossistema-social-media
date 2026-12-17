'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signIn } from '@/services/auth';
import { reactivateThisDeviceAfterLogin } from '@/lib/devices';
import BrandLogo from '@/components/BrandLogo';

function friendly(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'E-mail ou senha não conferem com o usuário criado no Supabase. Confira em Authentication → Users.';
  if (/email not confirmed/i.test(message)) return 'E-mail ainda não confirmado no Supabase. Confirme o usuário em Authentication → Users.';
  return message;
}
export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setLoading(true); setError('');
    try {
      await signIn(email.trim(), password);
      // Entrou com senha: se este aparelho estava desconectado, o acesso
      // volta (desconectar encerra a sessão, não bloqueia pra sempre).
      await reactivateThisDeviceAfterLogin();
      // Deep link da notificação push: se o destino veio em ?next=
      // (só caminho interno do gestor), cai direto nele após o login.
      const next = new URLSearchParams(window.location.search).get('next') ?? '';
      const safeNext = next === '/gestor' || next.startsWith('/gestor?')
        ? next : '/gestor';
      router.push(safeNext);
    }
    catch (err) { setError(friendly(err instanceof Error ? err.message : 'Não foi possível entrar.')); }
    finally { setLoading(false); }
  }
  return (
    <main className="login-wrap">
      <section className="login-card">
        <BrandLogo variant="themed" />
        <p className="eyebrow" style={{ marginTop: '1rem' }}>Ecossistema Social Media</p>
        <h1>Área do gestor</h1>
        <p className="muted">Entre para gerenciar clientes, planejamento, aprovações, métricas e automações.</p>
        <form className="form" onSubmit={submit} style={{ marginTop: '1.2rem' }}>
          <label>E-mail
            <input type="email" required autoComplete="email" placeholder="voce@agencia.com.br"
              value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label>Senha
            <span className="row" style={{ flexWrap: 'nowrap' }}>
              <input type={show ? 'text' : 'password'} required autoComplete="current-password"
                value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" className="button secondary small" onClick={() => setShow(!show)}>
                {show ? 'Ocultar' : 'Mostrar'}
              </button>
            </span>
          </label>
          {error ? <p className="error" role="alert">{error}</p> : null}
          <button className="button" disabled={loading} style={{ minHeight: 48, borderRadius: 12 }}>
            {loading ? 'Entrando…' : 'Entrar no ecossistema →'}
          </button>
        </form>
        <p className="muted small" style={{ marginTop: '1rem' }}>
          Cliente recebeu um Link Mágico? É só abrir o link — não precisa de senha.{' '}
          <Link href="/">Voltar ao início</Link>
        </p>
      </section>
    </main>
  );
}
