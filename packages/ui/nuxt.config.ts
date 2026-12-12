export default defineNuxtConfig({
  modules: ['@nuxt/fonts'],
  fonts: {
    families: [
      { name: 'Fraunces', weights: [400, 600] },
      { name: 'Source Sans 3', weights: [400, 600] },
      { name: 'Fira Code', weights: [400, 500] },
    ],
  },
})
