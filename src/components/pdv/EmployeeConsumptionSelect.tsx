import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { EmployeeConsumptionPerson } from '@/lib/employee-consumption';

export function EmployeeConsumptionSelect({ value, onChange, disabled = false }: { value: string; onChange: (person: string) => void; disabled?: boolean }) {
  const query = useQuery({
    queryKey: ['team-consumption-people'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('read_team_consumption_people');
      if (error) throw new Error(error.message);
      return data as unknown as EmployeeConsumptionPerson[];
    },
    staleTime: 60_000,
  });

  return <div className="space-y-2 rounded-lg border border-primary/40 bg-primary/5 p-3">
    <label className="block text-sm font-semibold">Funcionário para descontar
      <select aria-label="Funcionário para descontar" className="field mt-1 w-full" value={value} disabled={disabled || query.isPending || query.isError} onChange={event => onChange(event.target.value)}>
        <option value="">Selecione a pessoa</option>
        {(query.data ?? []).map(person => <option key={person.key} value={person.key}>{person.name} · {person.label}</option>)}
      </select>
    </label>
    {query.isPending && <p className="text-xs text-muted-foreground">Carregando funcionários…</p>}
    {query.isError && <p role="alert" className="text-xs text-destructive">Não foi possível carregar a equipe. Feche e tente novamente.</p>}
    {query.data && !query.data.length && <p className="text-xs text-warning">Nenhum atendente ou entregador disponível.</p>}
    <p className="text-xs text-muted-foreground">A comanda inteira ficará como saldo negativo da pessoa. Não entra como dinheiro no caixa nem como recebimento do entregador.</p>
  </div>;
}
