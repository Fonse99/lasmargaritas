"use client";

import type { ReactNode } from "react";
import CssBaseline from "@mui/material/CssBaseline";
import { createTheme, ThemeProvider } from "@mui/material/styles";

const theme = createTheme({
  palette: {
    primary: { main: "#14243f" },
    secondary: { main: "#476351" },
    background: { default: "#f7f8f4", paper: "#ffffff" },
    text: { primary: "#14243f", secondary: "#566478" },
    divider: "#e5e9e5",
    error: { main: "#a02d45" },
  },
  typography: {
    fontFamily: '"Segoe UI", system-ui, sans-serif',
    h1: { fontWeight: 760, letterSpacing: "-0.045em" },
    h2: { fontWeight: 750, letterSpacing: "-0.04em" },
    h3: { fontWeight: 730, letterSpacing: "-0.035em" },
    button: { textTransform: "none", fontWeight: 700 },
  },
  shape: { borderRadius: 12 },
  components: {
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: { root: { minHeight: 42, paddingInline: 15 } },
    },
    MuiDialog: { styleOverrides: { paper: { borderRadius: 20 } } },
    MuiTextField: { defaultProps: { size: "small" } },
    MuiPaper: { defaultProps: { elevation: 0 } },
  },
});

type ThemeProps = Readonly<{ children: ReactNode }>;

export function CatalogTheme({ children }: ThemeProps) {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      {children}
    </ThemeProvider>
  );
}
