"use client";

import { useState, useEffect, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Expense, PaymentMethod, Category, ExpenseStatus, ExpenseType } from "@/types";
import { PAYMENT_METHODS, MONTHS, TIPO_TEXTOS, METODOS_POR_TIPO } from "@/types";
import { useToast } from "@/hooks/use-toast";
import { formatCurrency, formatDate } from "@/lib/utils";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Camera, ImageUp, Loader2 } from "lucide-react";
import { reduzirImagem } from "@/lib/imagem";
import type { DadosComprovante } from "@/lib/comprovante";

interface ExpenseModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  expense?: Expense | null;
  groupId: string;
  userId: string;
  onSuccess: () => void;
  categories: Category[];
  tipo: ExpenseType;
}

function getDefaultMonth() { return new Date().getMonth() + 1; }
function getDefaultYear() { return new Date().getFullYear(); }
// data local (AAAA-MM-DD); toISOString() usaria UTC e viraria o dia seguinte à noite
function todayISO() { return new Date().toLocaleDateString("sv-SE"); }

export function ExpenseModal({ open, onOpenChange, expense, groupId, userId, onSuccess, categories, tipo }: ExpenseModalProps) {
  const { toast } = useToast();
  const textos = TIPO_TEXTOS[tipo];
  const methods = METODOS_POR_TIPO[tipo].map((k) => [k, PAYMENT_METHODS[k]] as [PaymentMethod, string]);
  const [loading, setLoading] = useState(false);
  // lançamentos já existentes iguais ao que está sendo adicionado (aguardando confirmação)
  const [similares, setSimilares] = useState<Expense[]>([]);
  const [lendo, setLendo] = useState(false);
  const leitura = useRef(0); // descarta a resposta se o formulário fechar durante a leitura
  const cameraRef = useRef<HTMLInputElement>(null);
  const arquivoRef = useRef<HTMLInputElement>(null);

  function fechar(aberto: boolean) {
    if (!aberto) { leitura.current++; setLendo(false); }
    onOpenChange(aberto);
  }

  async function lerArquivo(input: HTMLInputElement) {
    const arquivo = input.files?.[0];
    input.value = ""; // permite escolher o mesmo arquivo de novo
    if (!arquivo) return;
    const atual = ++leitura.current;
    setLendo(true);
    try {
      const imagem = await reduzirImagem(arquivo);
      const resposta = await fetch("/api/comprovante", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imagem, tipo }),
      });
      const dados = await resposta.json();
      if (!resposta.ok) throw new Error(dados.error);
      if (atual !== leitura.current) return;
      const { amount, date, description, payment_method, category } = dados as DadosComprovante;
      // o que não foi identificado continua como estava
      setForm((f) => ({
        ...f,
        ...(amount !== null && { amount: String(amount) }),
        ...(date && {
          date,
          payment_month: Number(date.slice(5, 7)) as typeof f.payment_month,
          payment_year: Number(date.slice(0, 4)),
        }),
        ...(description && { description }),
        ...(payment_method && { payment_method }),
        ...(category && { category }),
        status: "pago",
      }));
      toast({ title: "Comprovante lido", description: "Confira os dados antes de adicionar." });
    } catch (e) {
      if (atual !== leitura.current) return;
      toast({
        variant: "destructive",
        title: "Erro ao ler comprovante",
        description: e instanceof Error ? e.message : undefined,
      });
    }
    setLendo(false);
  }
  const [form, setForm] = useState({
    date: todayISO(),
    payment_month: getDefaultMonth(),
    payment_year: getDefaultYear(),
    payment_method: "pix" as PaymentMethod,
    description: "",
    category: "",
    amount: "",
    status: "pago" as ExpenseStatus,
  });

  useEffect(() => {
    if (expense) {
      setForm({
        date: expense.date,
        payment_month: expense.payment_month,
        payment_year: expense.payment_year,
        payment_method: expense.payment_method,
        description: expense.description,
        category: expense.category,
        amount: String(expense.amount),
        status: expense.status ?? "pago",
      });
    } else {
      setForm({
        date: todayISO(),
        payment_month: getDefaultMonth(),
        payment_year: getDefaultYear(),
        payment_method: "pix",
        description: "",
        category: categories[0]?.id ?? "",
        amount: "",
        status: "pago",
      });
    }
  }, [expense, open, categories]);

  async function salvar(confirmado: boolean) {
    const amount = parseFloat(form.amount.replace(",", "."));
    if (isNaN(amount) || amount <= 0) {
      toast({ variant: "destructive", title: "Valor inválido", description: "Informe um valor maior que zero." });
      return;
    }
    if (!form.category) {
      toast({ variant: "destructive", title: "Categoria obrigatória", description: "Selecione uma categoria." });
      return;
    }

    setLoading(true);
    const supabase = createClient();

    // Lançamento novo: avisa se o grupo já tem um com mesmo tipo, valor, categoria e data
    if (!expense && !confirmado) {
      const { data, error: erroBusca } = await supabase
        .from("expenses")
        .select("*, profiles(id, name, email, avatar_url)")
        .eq("group_id", groupId)
        .eq("type", tipo)
        .eq("date", form.date)
        .eq("category", form.category)
        .eq("amount", amount);
      if (erroBusca) {
        setLoading(false);
        toast({ variant: "destructive", title: "Erro ao verificar duplicidade", description: erroBusca.message });
        return;
      }
      if (data && data.length > 0) {
        setLoading(false);
        setSimilares(data);
        return;
      }
    }

    const payload = {
      date: form.date,
      payment_month: form.payment_month,
      payment_year: form.payment_year,
      payment_method: form.payment_method,
      description: form.description.trim(),
      category: form.category,
      amount,
      status: form.status,
      type: tipo,
      group_id: groupId,
      user_id: userId,
    };

    let error: string | null = null;

    if (expense) {
      const { error: err } = await supabase
        .from("expenses")
        .update({ ...payload, updated_at: new Date().toISOString() })
        .eq("id", expense.id);
      error = err?.message ?? null;
    } else {
      const { error: err } = await supabase.from("expenses").insert(payload);
      error = err?.message ?? null;
    }

    setLoading(false);
    setSimilares([]);

    if (error) {
      toast({ variant: "destructive", title: "Erro ao salvar", description: error });
      return;
    }

    toast({
      title: tipo === "receita"
        ? (expense ? "Receita atualizada!" : "Receita adicionada!")
        : (expense ? "Despesa atualizada!" : "Despesa adicionada!"),
      description: `${form.description} — R$ ${amount.toFixed(2).replace(".", ",")}`,
    });
    onOpenChange(false);
    onSuccess();
  }

  function handleSubmit(e: { preventDefault(): void }) {
    e.preventDefault();
    salvar(false);
  }

  const currentYear = new Date().getFullYear();
  const years = [currentYear - 1, currentYear, currentYear + 1];

  return (
    <Dialog open={open} onOpenChange={fechar}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle style={{ fontFamily: "Sora, sans-serif" }}>
            {expense ? `Editar ${tipo === "receita" ? "Receita" : "Despesa"}` : `Nova ${tipo === "receita" ? "Receita" : "Despesa"}`}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3">
          {!expense && (
            <div className="space-y-1.5 rounded-lg border border-dashed border-border p-3">
              <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => lerArquivo(e.target)} />
              <input ref={arquivoRef} type="file" accept="image/*" hidden onChange={(e) => lerArquivo(e.target)} />
              {lendo ? (
                <p className="flex items-center justify-center gap-2 py-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Lendo comprovante...
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Button type="button" variant="outline" className="gap-2" onClick={() => cameraRef.current?.click()}>
                    <Camera className="h-4 w-4" />
                    Tirar foto
                  </Button>
                  <Button type="button" variant="outline" className="gap-2" onClick={() => arquivoRef.current?.click()}>
                    <ImageUp className="h-4 w-4" />
                    Escolher imagem
                  </Button>
                </div>
              )}
              <p className="text-xs text-muted-foreground">
                Preenche os campos a partir do comprovante. A imagem é enviada à Anthropic para leitura.
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="exp-date">{tipo === "receita" ? "Data da receita" : "Data da despesa"}</Label>
              <Input
                id="exp-date"
                type="date"
                value={form.date}
                onChange={(e) => setForm({ ...form, date: e.target.value })}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exp-amount">Valor (R$)</Label>
              <Input
                id="exp-amount"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0,00"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Mês de competência</Label>
              <Select
                value={String(form.payment_month)}
                onValueChange={(v) => setForm({ ...form, payment_month: parseInt(v) as typeof form.payment_month })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(MONTHS).map(([k, v]) => (
                    <SelectItem key={k} value={k}>{v}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Ano</Label>
              <Select
                value={String(form.payment_year)}
                onValueChange={(v) => setForm({ ...form, payment_year: parseInt(v) })}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {years.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="exp-desc">Descrição</Label>
            <Input
              id="exp-desc"
              placeholder={tipo === "receita" ? "Ex: Salário, Aluguel recebido..." : "Ex: Supermercado, Conta de luz..."}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Categoria</Label>
            <Select value={form.category} onValueChange={(v) => setForm({ ...form, category: v })}>
              <SelectTrigger>
                <SelectValue placeholder="Selecione uma categoria" />
              </SelectTrigger>
              <SelectContent>
                {categories.map((cat) => (
                  <SelectItem key={cat.id} value={cat.id}>
                    <span className="flex items-center gap-2">
                      <span>{cat.emoji}</span>
                      <span>{cat.label}</span>
                    </span>
                  </SelectItem>
                ))}
                {categories.length === 0 && (
                  <p className="px-2 py-1.5 text-sm text-muted-foreground">Nenhuma categoria cadastrada</p>
                )}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label>{tipo === "receita" ? "Recebimento" : "Pagamento"}</Label>
            <Select
              value={form.payment_method}
              onValueChange={(v) => setForm({ ...form, payment_method: v as PaymentMethod })}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {methods.map(([key, label]) => (
                  <SelectItem key={key} value={key}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          </div>

          <div className="space-y-1.5">
            <Label>Situação</Label>
            <div className="grid grid-cols-2 gap-2">
              {(Object.entries(textos.status) as [ExpenseStatus, string][]).map(([key, label]) => (
                <Button
                  key={key}
                  type="button"
                  variant={form.status === key ? "default" : "outline"}
                  onClick={() => setForm({ ...form, status: key })}
                >
                  {key === "pago" ? "✓ " : "◷ "}{label}
                </Button>
              ))}
            </div>
          </div>

          <DialogFooter className="pt-2 gap-2">
            <Button type="button" variant="outline" onClick={() => fechar(false)}>Cancelar</Button>
            <Button type="submit" disabled={loading || lendo}>
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {loading ? "Salvando..." : expense ? "Atualizar" : "Adicionar"}
            </Button>
          </DialogFooter>
        </form>

        {/* Confirmação de lançamento repetido */}
        <Dialog open={similares.length > 0} onOpenChange={(o) => { if (!o) setSimilares([]); }}>
          <DialogContent className="max-w-sm max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{textos.singular === "receita" ? "Receita" : "Despesa"} parecida já lançada</DialogTitle>
              <DialogDescription>
                Já existe uma {textos.singular} com o mesmo valor, categoria e data. Deseja incluir mesmo assim?
              </DialogDescription>
            </DialogHeader>
            <ul className="space-y-2">
              {similares.map((item) => (
                <li key={item.id} className="rounded-lg border border-border p-3 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <span className="min-w-0 break-words font-medium">{item.description}</span>
                    <span className="font-bold">{formatCurrency(Number(item.amount))}</span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {formatDate(item.date)} · {categories.find((c) => c.id === item.category)?.label ?? item.category} · {item.profiles?.name ?? "?"}
                  </p>
                </li>
              ))}
            </ul>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setSimilares([])}>Cancelar</Button>
              <Button type="button" disabled={loading} onClick={() => salvar(true)}>
                {loading ? "Salvando..." : "Incluir mesmo assim"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </DialogContent>
    </Dialog>
  );
}
