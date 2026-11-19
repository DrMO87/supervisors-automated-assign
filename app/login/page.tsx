'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase/client';
import { Loader2 } from 'lucide-react';

// Explicit colours (not bg-white / text-slate-*) so the card stays white in Night mode,
// exactly like the sign-in card of the other Session Master apps.
const field =
  'sm-light-field w-full h-11 px-3.5 rounded-xl bg-[#ffffff] text-[#0f172a] border border-[#cbd5e1] text-[15px] placeholder:text-[#94a3b8] focus:outline-none focus:border-[#0a1f44] focus:ring-2 focus:ring-gold-500/50';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const router = useRouter();

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        throw error;
      }

      router.push('/');
      router.refresh();
    } catch (err: any) {
      setError(err.message || 'Failed to sign in. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full max-w-sm rounded-2xl bg-[#ffffff] p-6 sm:p-7 shadow-2xl text-[#0f172a]">
      <h1 className="text-xl font-display font-extrabold text-[#0a1f44]">Sign in</h1>
      <p className="mt-1 text-[13px] text-[#475569] leading-relaxed">
        Use the same account you use in the Session Master apps.
      </p>

      <form onSubmit={handleLogin} className="mt-5 space-y-4">
        <label className="block" htmlFor="email">
          <span className="block mb-1.5 text-[13px] font-semibold text-[#334155]">University email</span>
          <input
            id="email"
            type="email"
            dir="ltr"
            required
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@horus.edu.eg"
            className={field}
          />
        </label>

        <label className="block" htmlFor="password">
          <span className="block mb-1.5 text-[13px] font-semibold text-[#334155]">Password</span>
          <input
            id="password"
            type="password"
            dir="ltr"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={field}
          />
        </label>

        {error && (
          <p role="alert" className="text-[13px] font-semibold text-[#b91c1c]">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-[#0a1f44] text-[#ffffff] text-[14px] font-bold hover:bg-[#0c2a5c] disabled:opacity-60 transition-colors"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}
