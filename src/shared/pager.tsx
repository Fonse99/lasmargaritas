"use client";

import Button from "@mui/material/Button";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import ChevronLeftRounded from "@mui/icons-material/ChevronLeftRounded";
import ChevronRightRounded from "@mui/icons-material/ChevronRightRounded";
import { pageSizes } from "@/shared/paging";
import type { useCursor } from "@/shared/use-cursor";

type PagerProps = Readonly<{
  cursor: ReturnType<typeof useCursor>;
  next: string | null;
  loading: boolean;
  label: string;
  onNavigate?: () => void;
}>;

export function Pager({
  cursor,
  next,
  loading,
  label,
  onNavigate,
}: PagerProps) {
  return (
    <nav className="pagination" aria-label={label}>
      <TextField
        select
        className="page-size"
        label="Por página"
        value={cursor.size}
        onChange={(event) => {
          const nextSize = pageSizes.find(
            (size) => size === Number(event.target.value),
          );
          if (nextSize) {
            onNavigate?.();
            cursor.resize(nextSize);
          }
        }}
      >
        {pageSizes.map((size) => (
          <MenuItem key={size} value={size}>
            {size}
          </MenuItem>
        ))}
      </TextField>
      <div className="page-buttons">
        <Button
          disabled={!cursor.hasPrevious || loading}
          startIcon={<ChevronLeftRounded />}
          onClick={() => {
            onNavigate?.();
            cursor.previous();
          }}
        >
          Anterior
        </Button>
        <Button
          disabled={!next || loading}
          endIcon={<ChevronRightRounded />}
          onClick={() => {
            if (next) {
              onNavigate?.();
              cursor.next(next);
            }
          }}
        >
          Siguiente
        </Button>
      </div>
    </nav>
  );
}
