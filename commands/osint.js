const osintPanel = require('./_osint_panel');

module.exports = (api) => {
  api.add('osint', 'osint', 'Panneau OSINT interactif : sélecteur et formulaire de recherche', async (ctx) => {
    return osintPanel.panelData(ctx, null, null);
  });
};
