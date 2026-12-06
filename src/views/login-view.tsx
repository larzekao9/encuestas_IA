import { ActionForm, Submit, type FormAction } from "./ui";

export function LoginView({ action, email }: { action: FormAction; email?: string }) {
  return (
    <main className="mx-auto mt-24 max-w-sm px-4">
      <h1 className="mb-1 text-xl font-bold">PROANI · Encuestas postventa</h1>
      <p className="mb-4 text-sm text-stone-600">Ingreso de encargados</p>
      <ActionForm action={action} className="space-y-3">
        <label className="block text-sm">Correo
          <input name="email" type="email" required autoComplete="username" defaultValue={email} className="input" />
        </label>
        <label className="block text-sm">Contraseña
          <input name="password" type="password" required autoComplete="current-password" className="input" />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input name="remember" type="checkbox" defaultChecked={!!email} /> Recordar mis datos en esta computadora
        </label>
        <Submit>Ingresar</Submit>
      </ActionForm>
    </main>
  );
}
