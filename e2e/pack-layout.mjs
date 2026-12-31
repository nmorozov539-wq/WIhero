// Synthetic layout with two stacked members, a loose alias and a destination below.
export async function packLayout(page) {
    await page.reload();
    await page.waitForFunction(() => window.wihero?.app);
    await page.evaluate(async () => {
        const book = 'Moonlit Keep';
        await wihero.library.get(book);
        wihero.library.change(book,d => {
            const set = (uid,id,logic) => {
                const entry = d.entries[uid];
                entry.extensions = {wihero:{id,logic}};
                entry.disable = !!logic.pack;
                entry.comment = id;
                entry.key = [];
                entry.constant = false;
            };
            set(0,'stage',{pack:true,until:[[{id:'report',state:'closed'}],[{id:'actor',state:'closed'}]]});
            set(1,'member',{parent:'stage'});
            set(2,'report',{parent:'stage'});
            set(3,'actor',{aliases:[{pack:'stage',priority:100,permanent:true}]});
            set(4,'after',{when:[{id:'stage',state:'closed'}]});
            return true;
        },{quiet:true});
        const card = (x,y) => ({x,y,placed:true});
        const prefs = wihero.settings.books[book] ??= {defaults:{},folders:{}};
        prefs.v2 = {manual:true,frames:{stage:{w:720,h:372}},cards:{
            'id:stage':{...card(420,60),aliasSlots:{'actor|0':{x:48,y:96}}},
            'id:member':card(420,156),'id:report':card(420,228),
            'id:actor':card(72,564),'id:after':card(420,564),
        }};
        const S = wihero.app.state;
        S.mode = 'hero';
        S.hero.book = book;
        S.hero.active = 'canvas';
        wihero.app.refresh();
    });
    const ui = page.locator('#wihero-editor');
    await ui.locator('[aria-label="Fit to screen"]').click();
    return ui.locator('.alias-card[data-alias=actor]');
}

export async function packCrossings(page) {
    return page.locator('#wihero-editor .lhit[data-lid^="stage|"]').evaluate(path => {
        const pack = path.closest('.world').querySelector('[data-body=stage]').getBoundingClientRect();
        const ctm = path.getScreenCTM();
        let hits = 0;
        for (let i=0; i<path.getTotalLength(); i++) {
            const p = path.getPointAtLength(i).matrixTransform(ctm);
            if (p.x > pack.left && p.x < pack.right && p.y > pack.top && p.y < pack.bottom) hits++;
        }
        return hits;
    });
}
