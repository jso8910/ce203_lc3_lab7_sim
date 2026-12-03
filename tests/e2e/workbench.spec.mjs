import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{await page.goto('/');});
test('starts without sample source or an executable image',async({page})=>{
    await expect(page.getByRole('textbox',{name:'Assembly source'})).toHaveValue('');
    await expect(page.getByRole('checkbox',{name:'Line colours'})).not.toBeChecked();
    await expect(page.getByRole('combobox',{name:'Execution speed'})).toHaveCount(0);
    await expect(page.getByRole('button',{name:'Example',exact:true})).toHaveCount(0);
    await expect(page.getByRole('button',{name:'▶ Run',exact:true})).toBeDisabled();
    await expect(page.getByRole('button',{name:'Step',exact:true})).toBeDisabled();
    await expect(page.getByRole('button',{name:'Reset',exact:true})).toBeDisabled();
    await expect(page.getByTestId('FGCR')).toHaveText('x0000');
});
test('legacy source storage is not restored into the student editor',async({page})=>{
    await page.evaluate(()=>localStorage.setItem('keypad-source','legacy instructor source'));
    await page.reload();
    await expect(page.getByRole('textbox',{name:'Assembly source'})).toHaveValue('');
});
test('assembly errors preserve loaded program; stepping and breakpoints work',async({page})=>{
    const source=page.getByRole('textbox',{name:'Assembly source'});
    await source.fill('.ORIG x3000\nADD R0,R0,#16\n.END');
    await page.getByRole('button',{name:'Assemble & load'}).click();
    await expect(page.getByRole('status')).toContainText('range');
    await source.fill('.ORIG x3000\nADD R0,R0,#1\nHALT\n.END');
    await page.getByRole('button',{name:'Assemble & load'}).click();
    await page.getByRole('button',{name:'Step',exact:true}).click();
    await expect(page.getByRole('button',{name:/R0 x0001/})).toBeVisible();
    await page.getByRole('button',{name:'Reset',exact:true}).click();
    await page.getByRole('button',{name:'Breakpoint line 3',exact:true}).click();
    await page.getByRole('button',{name:'▶ Run',exact:true}).click();
    await expect(page.getByRole('button',{name:'PC x3001'})).toBeVisible();
    await expect(page.getByRole('button',{name:'▶ Run',exact:true})).toBeVisible();
});
test('paused keypad input stays in KPDR until execution advances or reset',async({page})=>{
    await page.getByRole('textbox',{name:'Assembly source'}).fill('.ORIG x3000\nLDI R0, KEY\nHALT\nKEY .FILL x4400\n.END');
    await page.getByRole('button',{name:'Assemble & load'}).click();
    const key=page.getByRole('button',{name:/^Key 6,/});
    await key.dispatchEvent('pointerdown',{pointerId:1});
    await key.dispatchEvent('pointerup',{pointerId:1});
    await expect(page.getByTestId('KPDR')).toHaveText('x0036');
    await page.getByRole('button',{name:'Step',exact:true}).click();
    await expect(page.getByRole('button',{name:'R0 x0036'})).toBeVisible();
    await expect(page.getByTestId('KPDR')).toHaveText('x0000');
    await key.dispatchEvent('pointerdown',{pointerId:2});
    await key.dispatchEvent('pointerup',{pointerId:2});
    await expect(page.getByTestId('KPDR')).toHaveText('x0036');
    await page.getByRole('button',{name:'Reset',exact:true}).click();
    await expect(page.getByTestId('KPDR')).toHaveText('x0000');
});
test('Next advances one instruction when not entering a subroutine',async({page})=>{
    await page.getByRole('textbox',{name:'Assembly source'}).fill('.ORIG x3000\nADD R0,R0,#1\nHALT\n.END');
    await page.getByRole('button',{name:'Assemble & load'}).click();
    await page.locator('.transport').getByRole('button',{name:'Next',exact:true}).click();
    await expect(page.getByRole('button',{name:'R0 x0001'})).toBeVisible();
    await expect(page.getByRole('button',{name:'PC x3001'})).toBeVisible();
});
test('Next steps over nested subroutine calls',async({page})=>{
    await page.getByRole('textbox',{name:'Assembly source'}).fill('.ORIG x3000\nJSR SUB\nADD R1,R1,#1\nHALT\nSUB ADD R0,R0,#1\nADD R2,R7,#0\nJSR NEST\nADD R7,R2,#0\nADD R0,R0,#1\nRET\nNEST ADD R0,R0,#1\nRET\n.END');
    await page.getByRole('button',{name:'Assemble & load'}).click();
    await page.locator('.transport').getByRole('button',{name:'Next',exact:true}).click();
    await expect(page.getByRole('button',{name:'PC x3001'})).toBeVisible();
    await expect(page.getByRole('button',{name:'R0 x0003'})).toBeVisible();
    await expect(page.getByRole('button',{name:'R1 x0000'})).toBeVisible();
});
test('console tab and terminal controls are absent',async({page})=>{
    await expect(page.getByRole('tab',{name:/console/i})).toHaveCount(0);
    await expect(page.getByLabel('Console output')).toHaveCount(0);
    await expect(page.getByRole('textbox',{name:'Terminal input'})).toHaveCount(0);
});
test('source upload is editable and layout stays within viewport',async({page})=>{
    await page.locator('input[type=file]').setInputFiles({name:'custom.asm',mimeType:'text/plain',buffer:Buffer.from('.ORIG x3000\nHALT\n.END')});
    await expect(page.getByRole('textbox',{name:'Assembly source'})).toHaveValue('.ORIG x3000\nHALT\n.END');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});
test('backgrounding pauses execution and clears held input',async({page,context})=>{
    await page.getByRole('textbox',{name:'Assembly source'}).fill('.ORIG x3000\nWAIT BR WAIT\n.END');
    await page.getByRole('button',{name:'Assemble & load'}).click();
    await page.getByRole('button',{name:'▶ Run',exact:true}).click();
    await page.getByRole('button',{name:/^Key 6,/}).dispatchEvent('pointerdown',{pointerId:1});
    const other=await context.newPage();await other.goto('about:blank');await other.bringToFront();
    await page.bringToFront();
    await expect(page.getByRole('button',{name:'▶ Run',exact:true})).toBeVisible();
    await expect(page.getByTestId('KPDR')).toHaveText('x0000');await other.close();
});
