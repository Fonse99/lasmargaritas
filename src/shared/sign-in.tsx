"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded";
import { json, message } from "@/shared/client";
import type { Api } from "@/shared/client";
import type { User } from "@/shared/models";

type SignInProps = Readonly<{
  api: Api;
  onLogin: (user: User) => void;
  demo: boolean;
  onInstall?: () => void;
}>;

export function SignIn({ api, onLogin, demo, onInstall }: SignInProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function authenticate(username: string, password: string) {
    setBusy(true);
    setError("");
    try {
      const { user } = (await api(
        "/session/login",
        json("POST", { username, password }),
      )) as { user: User | null };
      if (user) onLogin(user);
    } catch (caught) {
      setError(message(caught));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void authenticate(
      String(fields.get("username")),
      String(fields.get("password")),
    );
  }

  return (
    <main className="login-page">
      <section className="login-brand">
        <Typography component="h1" className="login-title">
          <Box
            component="img"
            src="/brand/logo-horizontal-blanco.svg"
            alt="Las Margaritas"
            width={2000}
            height={480}
          />
        </Typography>
        <Typography className="login-caption">
          Catálogo interno de la tienda
        </Typography>
      </section>
      <section className="login-form">
        <Typography variant="h2" component="h2" sx={{ fontSize: 35 }}>
          Iniciar sesión
        </Typography>
        <Typography color="text.secondary">
          Ingresa con tu usuario de la tienda.
        </Typography>
        <form onSubmit={submit}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            label="Usuario"
            name="username"
            autoComplete="username"
            required
            autoFocus
          />
          <TextField
            label="Contraseña"
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
          <Button
            type="submit"
            variant="contained"
            disabled={busy}
            endIcon={<ArrowForwardRounded />}
          >
            Entrar al catálogo
          </Button>
        </form>
        {onInstall && (
          <Button className="login-install" onClick={onInstall}>
            Instalar aplicación
          </Button>
        )}
        {demo && (
          <div className="demo-options">
            <Typography variant="body2" color="text.secondary">
              Demo con datos de ejemplo
            </Typography>
            <Button
              disabled={busy}
              onClick={() => void authenticate("admin", "demo")}
            >
              Entrar como administrador
            </Button>
            <Button
              disabled={busy}
              onClick={() => void authenticate("consulta", "demo")}
            >
              Probar solo lectura
            </Button>
          </div>
        )}
      </section>
    </main>
  );
}
