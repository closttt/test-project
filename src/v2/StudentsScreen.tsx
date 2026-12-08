import { useMemo, useState, type ReactNode } from "react";
import { Check, ChevronDown, Plus, RotateCcw, Trash2 } from "lucide-react";

import { formatDate, formatMoney, todayStr } from "@/lib/format";
import { paymentState, PAYMENT_STATE_META, type PaymentState } from "@/lib/payments";
import { studentStatus, studentTotals, STUDENT_STATUS_META, type StudentPayStatus } from "@/lib/students";
import { cn } from "@/lib/utils";
import { useData } from "@/store/DataProvider";
import { useToast } from "@/store/ToastProvider";
import type { Student } from "@/types";

import { plural } from "./model";
import { Screen } from "./Screen";

/**
 * «Ученики» — what stays of «Клиенты»: students and their monthly payments, in the v2 look.
 * Same rules as before (lib/students, lib/payments): the earliest pending payment sets the
 * status — просрочено / скоро оплата (≤3 дня) / запланировано; nothing pending → «оплата
 * проведена» if something was paid this month, else «нет оплат».
 */
export default function StudentsScreen() {
  const { students, addStudent } = useData();
  const active = students.filter((s) => s.active);
  const totals = useMemo(() => {
    let paidThisMonth = 0;
    let outstanding = 0;
    for (const s of students) {
      const t = studentTotals(s);
      paidThisMonth += t.paidThisMonth;
      outstanding += t.outstanding;
    }
    return { paidThisMonth, outstanding };
  }, [students]);

  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);

  return (
    <Screen
      title="Ученики"
      subtitle={active.length ? plural(active.length, "активный", "активных", "активных") : undefined}
      right={
        <button type="button" onClick={() => setAdding(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.07] px-3 py-1.5 text-[13px] text-white/85 hover:bg-white/[0.1]">
          <Plus className="h-4 w-4" /> Ученик
        </button>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Stat label="Оплачено в этом месяце" value={formatMoney(totals.paidThisMonth)} accent />
        <Stat label="Ожидается" value={formatMoney(totals.outstanding)} />
      </div>

      {adding && (
        <NewStudent
          onDone={(input) => {
            if (input) addStudent(input);
            setAdding(false);
          }}
        />
      )}

      <div className="space-y-2">
        {students.map((s) => (
          <StudentCard key={s.id} student={s} open={open === s.id} onToggle={() => setOpen(open === s.id ? null : s.id)} />
        ))}
        {students.length === 0 && !adding && (
          <p className="px-3 py-10 text-center text-[14px] text-white/40">Учеников пока нет — «+ Ученик» справа сверху.</p>
        )}
      </div>
    </Screen>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="rounded-2xl bg-white/[0.03] px-5 py-4">
      <div className="text-[13px] text-white/45">{label}</div>
      <div className={cn("mt-1 text-[22px] font-semibold tabular-nums tracking-[-0.01em]", accent ? "text-brand" : "text-white")}>{value}</div>
    </div>
  );
}

const TONE: Record<StudentPayStatus | PaymentState, string> = {
  paid: "bg-brand",
  overdue: "bg-risk",
  soon: "bg-amber-400",
  scheduled: "bg-white/40",
  none: "bg-white/25",
};

function StatusChip({ status, label }: { status: StudentPayStatus | PaymentState; label: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/[0.05] px-2.5 py-1 text-[12px] text-white/70">
      <span className={cn("h-1.5 w-1.5 rounded-full", TONE[status])} />
      {label}
    </span>
  );
}

function Split({ value, onChange }: { value: 1 | 2; onChange: (v: 1 | 2) => void }) {
  return (
    <div className="flex rounded-lg bg-white/[0.05] p-0.5 text-[13px]">
      {([1, 2] as const).map((v) => (
        <button
          key={v}
          type="button"
          onClick={() => onChange(v)}
          className={cn("rounded-md px-2.5 py-1", value === v ? "bg-white/[0.12] text-white" : "text-white/55 hover:text-white/85")}
        >
          {v} / мес
        </button>
      ))}
    </div>
  );
}

const field = "rounded-lg bg-white/[0.05] px-3 py-1.5 text-[14px] text-white/90 outline-none placeholder:text-white/30 focus:bg-white/[0.08] [color-scheme:dark]";

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1">
      <span className="text-[12px] text-white/45">{label}</span>
      {children}
    </label>
  );
}

function NewStudent({ onDone }: { onDone: (input: { name: string; monthlyFee: number; paymentsPerMonth: 1 | 2 } | null) => void }) {
  const [name, setName] = useState("");
  const [fee, setFee] = useState("");
  const [split, setSplit] = useState<1 | 2>(1);
  const submit = () => {
    if (!name.trim()) return;
    onDone({ name: name.trim(), monthlyFee: Math.round(Number(fee)) || 0, paymentsPerMonth: split });
  };
  return (
    <div className="flex flex-wrap items-end gap-3 rounded-2xl bg-white/[0.05] px-5 py-4">
      <Labeled label="Имя">
        <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && submit()} className={cn(field, "w-52")} />
      </Labeled>
      <Labeled label="Оплата в месяц">
        <input type="number" inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} placeholder="0" className={cn(field, "w-32")} />
      </Labeled>
      <Labeled label="Деление">
        <Split value={split} onChange={setSplit} />
      </Labeled>
      <div className="ml-auto flex gap-2">
        <button type="button" onClick={() => onDone(null)} className="rounded-lg px-3 py-1.5 text-[13px] text-white/55 hover:text-white/90">
          Отмена
        </button>
        <button type="button" onClick={submit} className="rounded-lg bg-brand px-3 py-1.5 text-[13px] font-medium text-brand-foreground hover:opacity-90">
          Добавить
        </button>
      </div>
    </div>
  );
}

function StudentCard({ student: s, open, onToggle }: { student: Student; open: boolean; onToggle: () => void }) {
  const { updateStudent, deleteStudent, restoreStudent, addStudentPayment, updateStudentPayment, deleteStudentPayment } = useData();
  const { toast } = useToast();
  const status = studentStatus(s);
  const t = studentTotals(s);
  const perPart = s.paymentsPerMonth > 0 ? Math.round(s.monthlyFee / s.paymentsPerMonth) : s.monthlyFee;
  const payments = [...s.payments].sort((a, b) => b.date.localeCompare(a.date));
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayStr());
  const add = (paid: boolean) => {
    addStudentPayment(s.id, { amount: Math.round(Number(amount)) || perPart, status: paid ? "paid" : "pending", date });
    setAmount("");
    setDate(todayStr());
  };

  return (
    <div className={cn("rounded-2xl transition-colors", open ? "bg-white/[0.045]" : "bg-white/[0.03] hover:bg-white/[0.045]", !s.active && "opacity-60")}>
      <button type="button" onClick={onToggle} className="flex w-full items-center gap-3 px-5 py-4 text-left">
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-white/40 transition-transform", !open && "-rotate-90")} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[15px] text-white/90">{s.name}</div>
          <div className="text-[13px] text-white/45">
            {formatMoney(s.monthlyFee)} · {s.paymentsPerMonth === 2 ? "2 платежа в месяц" : "1 платёж в месяц"}
          </div>
        </div>
        {t.outstanding > 0 && <span className="hidden text-[13px] tabular-nums text-white/45 sm:inline">ждём {formatMoney(t.outstanding)}</span>}
        <StatusChip status={status} label={STUDENT_STATUS_META[status].label} />
      </button>

      {open && (
        <div className="px-5 pb-5">
          <div className="border-t border-dashed border-white/[0.08] pt-3">
            <div className="pb-1 text-[11px] font-medium uppercase tracking-[0.12em] text-white/40">История оплат</div>
            {payments.length === 0 && <p className="py-2 text-[14px] text-white/40">Пока нет оплат.</p>}
            {payments.map((p) => {
              const st = paymentState(p);
              return (
                <div key={p.id} className="group flex items-center gap-4 border-b border-dashed border-white/[0.06] py-2.5 last:border-0">
                  <span className="w-28 shrink-0 text-[14px] tabular-nums text-white/90">{formatMoney(p.amount)}</span>
                  <span className="text-[13px] text-white/50">{formatDate(p.date)}</span>
                  <StatusChip status={st} label={PAYMENT_STATE_META[st].label} />
                  <span className="ml-auto flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                    <IconBtn
                      label={p.status === "paid" ? "Вернуть в ожидание" : "Отметить оплаченным"}
                      onClick={() => updateStudentPayment(s.id, p.id, { status: p.status === "paid" ? "pending" : "paid" })}
                    >
                      {p.status === "paid" ? <RotateCcw className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
                    </IconBtn>
                    <IconBtn label="Удалить оплату" danger onClick={() => deleteStudentPayment(s.id, p.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </IconBtn>
                  </span>
                </div>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-end gap-3">
            <Labeled label="Сумма">
              <input type="number" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={String(perPart)} className={cn(field, "w-32")} />
            </Labeled>
            <Labeled label="Дата">
              <input type="date" value={date} onChange={(e) => setDate(e.target.value || todayStr())} className={cn(field, "w-40")} />
            </Labeled>
            <button type="button" onClick={() => add(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-1.5 text-[13px] font-medium text-brand-foreground hover:opacity-90">
              <Check className="h-3.5 w-3.5" /> Оплачено
            </button>
            <button type="button" onClick={() => add(false)} className="rounded-lg bg-white/[0.07] px-3 py-1.5 text-[13px] text-white/85 hover:bg-white/[0.1]">
              Запланировать
            </button>
          </div>

          <div className="mt-4 flex flex-wrap items-end gap-3 border-t border-dashed border-white/[0.08] pt-4">
            <Labeled label="Оплата в месяц">
              <input
                type="number"
                inputMode="numeric"
                value={String(s.monthlyFee)}
                onChange={(e) => updateStudent(s.id, { monthlyFee: Math.round(Number(e.target.value)) || 0 })}
                className={cn(field, "w-32")}
              />
            </Labeled>
            <Labeled label="Деление">
              <Split value={s.paymentsPerMonth === 2 ? 2 : 1} onChange={(v) => updateStudent(s.id, { paymentsPerMonth: v })} />
            </Labeled>
            <button
              type="button"
              onClick={() => updateStudent(s.id, { active: !s.active })}
              className="rounded-lg px-3 py-1.5 text-[13px] text-white/55 hover:bg-white/[0.06] hover:text-white/90"
            >
              {s.active ? "Сделать неактивным" : "Вернуть в активные"}
            </button>
            <button
              type="button"
              onClick={() => {
                const snapshot = s;
                deleteStudent(s.id);
                toast("Ученик удалён", { actionLabel: "Вернуть", onAction: () => restoreStudent(snapshot) });
              }}
              className="ml-auto rounded-lg px-3 py-1.5 text-[13px] text-white/40 hover:text-risk"
            >
              Удалить ученика
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function IconBtn({ label, danger, onClick, children }: { label: string; danger?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className={cn("rounded-md p-1.5 text-white/45 hover:bg-white/[0.07]", danger ? "hover:text-risk" : "hover:text-white/90")}
    >
      {children}
    </button>
  );
}
