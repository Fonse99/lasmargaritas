"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Alert from "@mui/material/Alert";
import Button from "@mui/material/Button";
import Checkbox from "@mui/material/Checkbox";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import FormControlLabel from "@mui/material/FormControlLabel";
import Switch from "@mui/material/Switch";
import TextField from "@mui/material/TextField";
import { json, message } from "@/shared/client";
import type { Api } from "@/shared/client";
import type { Permissions, User } from "@/shared/models";
import { accountSchema } from "@/shared/schemas";
import { useMutation } from "@/shared/use-mutation";

type AccountDialogProps = Readonly<{
  api: Api;
  user: User | null;
  onClose: () => void;
  onSaved: () => void;
}>;
const initialPermissions: Permissions = {
  read: true,
  write: false,
  delete: false,
};

export function AccountDialog({
  api,
  user,
  onClose,
  onSaved,
}: AccountDialogProps) {
  const [permissions, setPermissions] = useState(
    user?.permissions ?? initialPermissions,
  );
  const [active, setActive] = useState(user?.active ?? true);
  const [error, setError] = useState("");
  const { busy, send } = useMutation(api);
  const isAdmin = user?.role === "admin";

  function changePermission(name: keyof Permissions, enabled: boolean) {
    setPermissions((previous) => {
      if (name === "read" && !enabled)
        return { read: false, write: false, delete: false };
      return { ...previous, [name]: enabled };
    });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const result = accountSchema.safeParse({
      username: data.get("username"),
      password: data.get("password"),
      displayName: data.get("displayName"),
      active,
      permissions,
    });
    if (!result.success) {
      setError(
        "Revisa el nombre, usuario y contraseña. El usuario admite letras, números, punto, guion y guion bajo.",
      );
      return;
    }
    try {
      const payload = {
        account: result.data,
        ...(user ? { version: user.version } : {}),
      };
      await send(
        user ? `/users/${user.id}` : "/users",
        json(user ? "PATCH" : "POST", payload),
      );
      onSaved();
    } catch (caught) {
      setError(message(caught));
    }
  }

  return (
    <Dialog
      open
      onClose={busy ? undefined : onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby="account-title"
    >
      <form onSubmit={(event) => void submit(event)}>
        <DialogTitle id="account-title">
          {user ? "Editar usuario" : "Nuevo usuario"}
        </DialogTitle>
        <DialogContent dividers className="form-grid">
          {error && (
            <Alert severity="error" className="form-full">
              {error}
            </Alert>
          )}
          <TextField
            label="Nombre visible"
            name="displayName"
            required
            autoFocus
            defaultValue={user?.displayName}
            slotProps={{ htmlInput: { minLength: 2, maxLength: 80 } }}
          />
          <TextField
            label="Nombre de usuario"
            name="username"
            required
            autoComplete="off"
            defaultValue={user?.username}
            slotProps={{
              htmlInput: { minLength: 3, maxLength: 32, spellCheck: false },
            }}
          />
          <TextField
            className="form-full"
            label={user ? "Nueva contraseña" : "Contraseña"}
            name="password"
            type="password"
            autoComplete="new-password"
            required={!user}
            helperText={
              user
                ? "Deja el campo vacío para conservar la contraseña."
                : "Usa entre 12 y 128 caracteres."
            }
            slotProps={{ htmlInput: { minLength: 12, maxLength: 128 } }}
          />
          {!isAdmin && (
            <>
              <fieldset className="permissions-fieldset form-full">
                <legend>Permisos de Productos</legend>
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={permissions.read}
                      onChange={(_, enabled) =>
                        changePermission("read", enabled)
                      }
                    />
                  }
                  label="Lectura"
                />
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={permissions.write}
                      disabled={!permissions.read}
                      onChange={(_, enabled) =>
                        changePermission("write", enabled)
                      }
                    />
                  }
                  label="Escritura"
                />
                <FormControlLabel
                  control={
                    <Checkbox
                      checked={permissions.delete}
                      disabled={!permissions.read}
                      onChange={(_, enabled) =>
                        changePermission("delete", enabled)
                      }
                    />
                  }
                  label="Eliminación"
                />
              </fieldset>
              <FormControlLabel
                className="form-full"
                control={
                  <Switch
                    checked={active}
                    onChange={(_, enabled) => setActive(enabled)}
                  />
                }
                label="Cuenta activa"
              />
            </>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button type="submit" variant="contained" disabled={busy}>
            Guardar usuario
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
