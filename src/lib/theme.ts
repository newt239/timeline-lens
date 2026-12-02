export const syncColorScheme = () => {
  const query = window.matchMedia("(prefers-color-scheme: dark)");
  const apply = () => {
    const theme = query.matches ? "dark" : "light";
    document.documentElement.classList.toggle("dark", query.matches);
    document.documentElement.dataset.theme = theme;
  };
  apply();
  query.addEventListener("change", apply);
};
