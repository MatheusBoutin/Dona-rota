<template>
  <main class="container">
    <header class="page-heading">
      <h1>Bem-vinda ao Dona Rota!</h1>
      <p>O que vamos organizar hoje?</p>
    </header>
    <div class="action-grid">
      <RouterLink class="card action-card" to="/nova-viagem">
        <span class="action-icon" aria-hidden="true">＋</span>
        <h2>Criar nova viagem</h2>
        <p>Vamos planejar outra viagem?</p>
      </RouterLink>
      <RouterLink class="card action-card" to="/viagens">
        <span class="action-icon" aria-hidden="true">▤</span>
        <h2>Minhas viagens</h2>
        <p>Veja e organize suas viagens cadastradas.</p>
      </RouterLink>
    </div>
  </main>
</template>
