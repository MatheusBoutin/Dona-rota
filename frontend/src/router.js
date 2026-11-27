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
  { path: '/viagens/:id/assentos', component: SeatsView },
] });
