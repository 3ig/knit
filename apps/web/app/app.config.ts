export default defineAppConfig({
  knit: {
    // Who may create an account. true: anyone, at /accounts/signup (the example blog's comments need it).
    // false: only the people you add in the admin (Users → Add user).
    accounts: { allowSignup: true },
  },
})
