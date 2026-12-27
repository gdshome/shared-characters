// Shows administrators the way to the page of the server part (server/index.js).
const HTML = `
<div class="inline-drawer" id="sc_settings">
    <div class="inline-drawer-toggle inline-drawer-header">
        <b>Shared Characters</b>
        <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
    </div>
    <div class="inline-drawer-content"><a class="menu_button" href="/api/plugins/shared-characters/manage" target="_blank" rel="noopener">Choose shared characters</a></div>
</div>`;

jQuery(async () => {
    const status = await fetch('/api/plugins/shared-characters/status', { cache: 'no-store' }).then(r => r.ok ? r.json() : null, () => null);
    if (status?.admin) $('#extensions_settings2').append(HTML);
    if (!status) console.warn('[Shared Characters] The server part is not running.');
});
