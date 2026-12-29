"use client";

import type { Expense, Category, ExpenseType } from "@/types";
import { PAYMENT_METHODS, MONTHS, TIPO_TEXTOS } from "@/types";
import { formatCurrency, formatDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { Pencil, Trash2 } from "lucide-react";

interface ExpenseDetailsProps {
  expense: Expense | null;
  category: Pick<Category, "label" | "emoji"> | null;
  tipo: ExpenseType;
  canEdit: boolean;
  onClose: () => void;
  onEdit: (expense: Expense) => void;
  onDelete: (expense: Expense) => void;
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

export function ExpenseDetails({ expense, category, tipo, canEdit, onClose, onEdit, onDelete }: ExpenseDetailsProps) {
  const textos = TIPO_TEXTOS[tipo];
  const nomeTipo = tipo === "receita" ? "Receita" : "Despesa";

  const linhas: [string, string][] = expense ? [
    [textos.pessoa, expense.profiles?.name ?? "?"],
    [`Data da ${textos.singular}`, formatDate(expense.date)],
    ["Competência", `${MONTHS[expense.payment_month]} de ${expense.payment_year}`],
    ["Categoria", category ? `${category.emoji} ${category.label}` : expense.category],
    [textos.meio, PAYMENT_METHODS[expense.payment_method] ?? expense.payment_method],
    ["Situação", textos.status[expense.status ?? "pago"]],
    ...(expense.created_at ? [["Lançado em", formatDateTime(expense.created_at)] as [string, string]] : []),
    ...(expense.updated_at && expense.updated_at !== expense.created_at
      ? [["Atualizado em", formatDateTime(expense.updated_at)] as [string, string]]
      : []),
  ] : [];

  return (
    <Dialog open={!!expense} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent
        className="max-w-md max-h-[90vh] overflow-y-auto focus:outline-none"
        // Foca o próprio popup, para nenhum botão abrir já destacado
        onOpenAutoFocus={(e) => { e.preventDefault(); (e.currentTarget as HTMLElement).focus(); }}
      >
        {expense && (
          <>
            <DialogHeader>
              <DialogDescription>Detalhes da {textos.singular}</DialogDescription>
              <DialogTitle className="break-words leading-snug" style={{ fontFamily: "Sora, sans-serif" }}>
                {expense.description}
              </DialogTitle>
            </DialogHeader>

            <p className="text-3xl font-bold text-foreground">{formatCurrency(Number(expense.amount))}</p>

            <dl className="divide-y divide-border">
              {linhas.map(([rotulo, valor]) => (
                <div key={rotulo} className="flex items-start justify-between gap-4 py-2 text-sm">
                  <dt className="text-muted-foreground">{rotulo}</dt>
                  <dd className="min-w-0 break-words text-right font-medium">{valor}</dd>
                </div>
              ))}
            </dl>

            {canEdit && (
              <DialogFooter className="gap-2">
                <Button variant="outline" className="gap-2 text-destructive" onClick={() => onDelete(expense)}>
                  <Trash2 className="h-4 w-4" />
                  Excluir {nomeTipo.toLowerCase()}
                </Button>
                <Button className="gap-2" onClick={() => onEdit(expense)}>
                  <Pencil className="h-4 w-4" />
                  Editar
                </Button>
              </DialogFooter>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
