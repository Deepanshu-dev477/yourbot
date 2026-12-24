/** Shadow-DOM styles: nothing leaks into or out of the host page. */
export const CSS = `
:host{all:initial}
*{box-sizing:border-box}
.wrap{position:fixed;z-index:2147483000;display:flex;align-items:center;gap:12px;font:500 14px/1.2 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.wrap.right{right:max(20px,env(safe-area-inset-right))}
.wrap.left{left:max(20px,env(safe-area-inset-left));flex-direction:row-reverse}
.btn{width:52px;height:52px;border:0;border-radius:50%;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 6px 20px rgba(0,0,0,.2);transition:transform .15s ease;padding:0}
.btn:hover{transform:scale(1.05)}.btn:active{transform:scale(.95)}
.btn:focus-visible{outline:3px solid currentColor;outline-offset:3px}
.btn svg{width:24px;height:24px}.btn img{width:32px;height:32px;border-radius:50%;object-fit:cover}
.label{display:none;background:#fff;color:#111;padding:6px 12px;border-radius:999px;box-shadow:0 4px 14px rgba(0,0,0,.15);white-space:nowrap}
.panel{position:fixed;z-index:2147483001;inset:0;width:100%;height:100dvh;border:0;background:#fff;display:none;opacity:0;transform:translateY(12px);transition:opacity .18s ease,transform .18s ease}
.panel.open{display:block}.panel.shown{opacity:1;transform:none}
@media (min-width:640px){
.btn{width:56px;height:56px}
.label{display:inline-block}
.panel{inset:auto;width:380px;height:min(600px,calc(100dvh - 120px));border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.25);overflow:hidden}
}
@media (max-width:639px){.wrap.hide-mobile{display:none}}
@media (prefers-reduced-motion:reduce){.btn,.panel{transition:none}}
`;
