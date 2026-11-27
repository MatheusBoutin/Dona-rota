export const formatDate = (value) => value ? `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}` : 'Data ainda não definida';
export const formatMoney = (value) => value == null ? 'Valor ainda não definido' : new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value));
export const tripName = (trip) => trip.destination || 'Viagem em planejamento';
export const creationDate = (trip) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' }).format(new Date(trip.createdAt));
