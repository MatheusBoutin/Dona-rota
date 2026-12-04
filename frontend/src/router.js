import { createRouter, createWebHistory } from 'vue-router';
import HomeView from './views/HomeView.vue';
import CreateTripView from './views/CreateTripView.vue';
import TripsView from './views/TripsView.vue';
import TripDetailsView from './views/TripDetailsView.vue';
import EditTripView from './views/EditTripView.vue';
import SeatsView from './views/SeatsView.vue';
export default createRouter({ history: createWebHistory(), routes: [
  { path: '/', component: HomeView }, { path: '/nova-viagem', component: CreateTripView },
  { path: '/viagens', component: TripsView }, { path: '/viagens/:id', component: TripDetailsView },
  { path: '/viagens/:id/editar', component: EditTripView },
  { path: '/viagens/:id/historico', component: () => import('./views/TripHistoryView.vue') },
  { path: '/viagens/:id/assentos', component: SeatsView },
  { path: '/viagens/:id/pagamentos/:passengerId?', component: () => import('./views/PaymentsView.vue') },
  { path: '/viagens/:id/relatorios', component: () => import('./views/ReportsView.vue') },
  { path: '/viagens/:id/hospedagem', component: () => import('./views/LodgingView.vue') },
  { path: '/viagens/:id/despesas', component: () => import('./views/ExpensesView.vue') },
] });
