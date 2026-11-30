import { useQuery } from "@tanstack/react-query";
import { api } from "../../lib/api.js";
import { supabase } from "../../lib/supabase.js";
import { useSession } from "../../app/session.jsx";
import SupabaseAuth, { TestEnvSignIn } from "./AuthForms.jsx";
import AuthShell from "./AuthShell.jsx";
import { DemoBadge, ErrorState, Loading } from "../../components/ui.jsx";

function DemoLogin() {
  const { loginDemo } = useSession();
  const users = useQuery({ queryKey: ["demo-users"], queryFn: () => api("/demo/users") });
  if (users.isLoading) return <Loading />;
  if (users.isError) return <ErrorState error={users.error} onRetry={users.refetch} />;
  return (
    <>
      <div className="flex items-center gap-2 mb-1"><h1 className="font-display text-xl">Демо-режим</h1><DemoBadge /></div>
      <p className="text-sm text-muted mb-4">
        Supabase не підключено, тому працюють демонстраційні дані. Оберіть демо-користувача — так можна перевірити ролі та ізоляцію університетів.
      </p>
      <ul className="space-y-2">
        {users.data.map((u) => (
          <li key={u.id}>
            <button className="w-full text-left card p-3 hover:border-primary" onClick={() => loginDemo(u.id)}>
              <div className="font-semibold">{u.display_name}</div>
              <div className="text-xs text-muted">{u.note} · {u.university}</div>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

function TestEnvLogin() {
  const { loginDemo } = useSession();
  const signIn = async (email, password) => {
    try {
      const { user_id } = await api("/demo/login", { method: "POST", body: { email, password } });
      loginDemo(user_id);
      return { error: null };
    } catch (e) {
      return { error: { message: e.message } };
    }
  };
  return <TestEnvSignIn signIn={signIn} />;
}

export default function LoginPage() {
  const { isDemo, config } = useSession();
  return (
    <AuthShell title="Знайти. Запитати." accent="Поділитися."
      text="Конспекти, лабораторні, підготовка до іспитів і відповіді однокурсників — в одному місці, впорядковано за предметами та темами.">
      {isDemo ? (config?.demo_auth === "password" ? <TestEnvLogin /> : <DemoLogin />) : supabase ? <SupabaseAuth /> : (
        <div className="text-sm text-danger">Вкажіть VITE_SUPABASE_URL і VITE_SUPABASE_ANON_KEY у frontend/.env</div>
      )}
    </AuthShell>
  );
}
