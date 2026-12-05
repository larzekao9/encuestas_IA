import { ActionForm, Submit, type FormAction } from "./ui";

export function LoginView({ action }: { action: FormAction }) {
  return (
    <main className="mx-auto mt-24 max-w-sm px-4">
      <h1 className="mb-1 text-xl font-bold">PROANI · Encuestas postventa</h1>
      <p className="mb-4 text-sm text-stone-600">Ingreso de encargados</p>
      <ActionForm action={action} className="space-y-3">
        <label className="block text-sm">Correo
          <input name="email" type="email" required autoComplete="username" className="input" />
        </label>
        <label className="block text-sm">Contraseña
          <input name="password" type="password" required autoComplete="current-password" className="input" />
        </label>
        <Submit>Ingresar</Submit>
      </ActionForm>
    </main>
  );
}
