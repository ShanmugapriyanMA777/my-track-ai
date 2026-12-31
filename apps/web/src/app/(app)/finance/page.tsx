'use client';

import React, { useEffect, useState } from 'react';
import { summarizeMonthlyFinance } from '@mytrack/business-logic';
import { formatCurrency } from '@mytrack/ui';
import { BudgetPlanRow } from '@/components/MinimalCharts';
import type { Budget, SavingsGoal, Subscription, Transaction } from '@mytrack/types';

export default function FinancePage() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [savingsGoals, setSavingsGoals] = useState<SavingsGoal[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [monthKey, setMonthKey] = useState(() => new Date().toISOString().slice(0, 7));

  const [txType, setTxType] = useState<'expense' | 'income'>('expense');
  const [txCategory, setTxCategory] = useState('Food');
  const [txAmount, setTxAmount] = useState('');
  const [txDesc, setTxDesc] = useState('');
  const [budgetCat, setBudgetCat] = useState('Food');
  const [budgetLimit, setBudgetLimit] = useState('5000');
  const [subName, setSubName] = useState('');
  const [subAmount, setSubAmount] = useState('');
  const [subDate, setSubDate] = useState(() => new Date().toISOString().slice(0, 10));

  async function load() {
    const res = await fetch('/api/finance');
    if (res.ok) {
      const data = await res.json();
      setTransactions(data.transactions || []);
      setBudgets(data.budgets || []);
      setSavingsGoals(data.savingsGoals || []);
      setSubscriptions(data.subscriptions || []);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function addTx(e: React.FormEvent) {
    e.preventDefault();
    if (!txAmount || !txDesc.trim()) return;
    await fetch('/api/finance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tx_type: txType,
        category: txCategory.trim() || 'General',
        amount: Number(txAmount),
        description: txDesc.trim(),
      }),
    });
    setTxAmount('');
    setTxDesc('');
    await load();
  }

  async function saveBudget(e: React.FormEvent) {
    e.preventDefault();
    await fetch('/api/finance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'budget',
        category: budgetCat.trim() || 'General',
        month_key: monthKey,
        monthly_limit: Number(budgetLimit),
      }),
    });
    await load();
  }

  async function addSub(e: React.FormEvent) {
    e.preventDefault();
    if (!subName.trim() || !subAmount) return;
    await fetch('/api/finance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'subscription',
        name: subName.trim(),
        amount: Number(subAmount),
        next_renewal_date: subDate,
      }),
    });
    setSubName('');
    setSubAmount('');
    await load();
  }

  const summary = summarizeMonthlyFinance({ transactions, budgets, monthKey });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">Finance</h1>
          <p className="text-[14px] text-[#5f6368]">Income, expenses, monthly budgets, savings goals, and recurring subscriptions.</p>
        </div>
        <input
          type="month"
          value={monthKey}
          onChange={(e) => setMonthKey(e.target.value)}
          aria-label="Filter finance month"
          className="mt-input w-auto h-9 min-h-0 num"
        />
      </div>

      <div className="rounded-md border border-[#e6e6e6] bg-white px-4 py-2.5 text-[12px] text-[#5f6368]">
        Manual & user-authorized ledger only. MyTrack AI does not connect to banking credentials unless an explicitly authorized integration is configured.
      </div>

      <section className="mt-kpis">
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Monthly income</div>
          <div className="mt-1 text-[26px] font-bold num text-[#247b50]">{formatCurrency(summary.totalIncome)}</div>
        </div>
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Monthly expenses</div>
          <div className="mt-1 text-[26px] font-bold num">{formatCurrency(summary.totalExpense)}</div>
        </div>
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Net balance</div>
          <div className={`mt-1 text-[26px] font-bold num ${summary.netSavings < 0 ? 'text-[#c4242a]' : ''}`}>
            {formatCurrency(summary.netSavings)}
          </div>
        </div>
        <div className="mt-kpi">
          <div className="text-[13px] text-[#5f6368]">Active subscriptions</div>
          <div className="mt-1 text-[26px] font-medium num">{subscriptions.filter((s) => s.is_active).length}</div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-12 items-start">
        <section className="lg:col-span-6 mt-panel space-y-4">
          <h2 className="text-[16px] font-semibold">Record transaction</h2>
          <form onSubmit={addTx} className="grid gap-2 sm:grid-cols-12">
            <select value={txType} onChange={(e) => setTxType(e.target.value as 'expense' | 'income')} className="mt-input sm:col-span-3">
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </select>
            <input value={txCategory} onChange={(e) => setTxCategory(e.target.value)} placeholder="Category" className="mt-input sm:col-span-3" />
            <input type="number" step="0.01" required value={txAmount} onChange={(e) => setTxAmount(e.target.value)} placeholder="Amount" className="mt-input sm:col-span-3 num" />
            <button type="submit" className="mt-btn primary sm:col-span-3">Save</button>
            <input required value={txDesc} onChange={(e) => setTxDesc(e.target.value)} placeholder="Description (e.g. Cloud hosting, Groceries, Stipend)" className="mt-input sm:col-span-12" />
          </form>

          <div className="pt-2 border-t border-[#f0f0f0] space-y-3">
            <h3 className="text-[14px] font-semibold">Monthly budgets · {monthKey}</h3>
            <form onSubmit={saveBudget} className="flex flex-wrap gap-2">
              <input value={budgetCat} onChange={(e) => setBudgetCat(e.target.value)} placeholder="Category" className="mt-input flex-1" />
              <input type="number" value={budgetLimit} onChange={(e) => setBudgetLimit(e.target.value)} placeholder="Monthly limit" className="mt-input w-32 num" />
              <button type="submit" className="mt-btn">Set limit</button>
            </form>
            {summary.byCategory.length === 0 ? (
              <p className="text-[13px] text-[#5f6368]">No spending or budget categories for this month yet.</p>
            ) : (
              <div className="space-y-3">
                {summary.byCategory.map((b) => (
                  <BudgetPlanRow
                    key={b.category}
                    label={b.category}
                    spent={b.spent}
                    limit={b.limit}
                    formatValue={(n) => formatCurrency(n)}
                  />
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="lg:col-span-6 mt-panel space-y-4">
          <h2 className="text-[16px] font-semibold">Recent ledger & subscriptions</h2>
          {transactions.length === 0 ? (
            <p className="text-[13px] text-[#5f6368]">No transactions recorded yet.</p>
          ) : (
            <table className="mt-table">
              <thead>
                <tr>
                  <th>Description</th>
                  <th>Category</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {transactions.slice(0, 8).map((tx) => (
                  <tr key={tx.id}>
                    <td className="font-medium">{tx.description}</td>
                    <td className="text-[#5f6368]">{tx.category}</td>
                    <td className={`num font-medium ${tx.tx_type === 'income' ? 'text-[#247b50]' : ''}`}>
                      {tx.tx_type === 'income' ? '+' : '−'}
                      {formatCurrency(tx.amount, tx.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <div className="pt-3 border-t border-[#f0f0f0] space-y-3">
            <h3 className="text-[14px] font-semibold">Recurring subscriptions ({subscriptions.length})</h3>
            <form onSubmit={addSub} className="flex flex-wrap gap-2">
              <input value={subName} onChange={(e) => setSubName(e.target.value)} placeholder="Service name" className="mt-input flex-1" />
              <input type="number" value={subAmount} onChange={(e) => setSubAmount(e.target.value)} placeholder="Amount" className="mt-input w-24 num" />
              <input type="date" value={subDate} onChange={(e) => setSubDate(e.target.value)} className="mt-input w-auto" />
              <button type="submit" className="mt-btn">Add</button>
            </form>
            {subscriptions.map((s) => (
              <div key={s.id} className="flex justify-between text-[13px] py-1">
                <span>{s.name} ({s.billing_cycle})</span>
                <span className="num font-medium">{formatCurrency(s.amount, s.currency)} · {s.next_renewal_date}</span>
              </div>
            ))}
            {savingsGoals.length > 0 && (
              <div className="text-[12px] text-[#5f6368]">Savings goals tracked: {savingsGoals.length}</div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
