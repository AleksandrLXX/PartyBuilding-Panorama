<script setup>
defineProps({ name: { type: String, required: true } })
</script>

<template>
  <svg class="dashboard-icon" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    <template v-if="name === 'committee'"><path d="M5 26h22M8 26V13l8-5 8 5v13M12 26v-7h8v7M16 3v5M13 4h6"/><path d="M10 15h1m10 0h1"/></template>
    <template v-else-if="name === 'general'"><rect x="12" y="4" width="8" height="7" rx="1"/><rect x="3" y="21" width="8" height="7" rx="1"/><rect x="12" y="21" width="8" height="7" rx="1"/><rect x="21" y="21" width="8" height="7" rx="1"/><path d="M16 11v5M7 21v-5h18v5M16 16v5"/></template>
    <template v-else-if="name === 'branch'"><path d="M8 27V5h15l-3 5 3 5H8M5 27h15"/><path d="m14 7 .8 1.6 1.7.3-1.2 1.2.3 1.8-1.6-.8-1.6.8.3-1.8-1.2-1.2 1.7-.3z"/></template>
    <template v-else-if="name === 'member'"><circle cx="16" cy="10" r="5"/><path d="M7 27v-2a9 9 0 0 1 18 0v2H7zM11 24h10"/></template>
    <template v-else-if="name === 'staff'"><circle cx="16" cy="10" r="4"/><path d="M8 26v-2a8 8 0 0 1 16 0v2zM11 18l5 4 5-4M14 22l2 4 2-4"/></template>
    <template v-else-if="name === 'student'"><path d="m3 11 13-6 13 6-13 6-13-6zM9 14v6c0 3 14 3 14 0v-6M27 12v8"/><circle cx="27" cy="22" r="1"/></template>
    <template v-else-if="name === 'retired'"><circle cx="16" cy="9" r="4"/><path d="M7 26v-1a9 9 0 0 1 18 0v1H7zM11 17l5 4 5-4M12 26v-3m8 3v-3"/></template>
    <template v-else-if="name === 'united'"><circle cx="16" cy="9" r="3"/><circle cx="7" cy="13" r="2.5"/><circle cx="25" cy="13" r="2.5"/><path d="M10 26v-2a6 6 0 0 1 12 0v2M3 25v-2a4 4 0 0 1 6-3.5M29 25v-2a4 4 0 0 0-6-3.5"/></template>
    <template v-else-if="name === 'union'"><path d="M4 16l5-4 5 2 3-2 5 1 6 5-6 7-5-2-3 2-8-6zM4 16l-2 3 5 5 2-2M28 18l2 2-4 5-2-2M14 14l-2 3 3 2 4-2 5 4"/></template>
    <template v-else-if="name === 'youth'"><circle cx="16" cy="15" r="10"/><path d="M16 5v4M8 10l3 2m13-2-3 2M11 24l-2 5 7-3 7 3-2-5"/><path d="m16 10 1.5 3 3.3.5-2.4 2.3.6 3.3-3-1.6-3 1.6.6-3.3-2.4-2.3 3.3-.5z"/></template>
    <template v-else-if="name === 'women'"><circle cx="16" cy="12" r="7"/><path d="M16 19v10M11 24h10"/><path d="M13 12c1-3 5-3 6 0"/></template>
  </svg>
</template>

<style scoped>
.dashboard-icon { display: block; width: 58%; height: 58%; flex: none; }
</style>
