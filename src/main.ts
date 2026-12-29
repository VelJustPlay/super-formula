import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/barlow-condensed/900.css';
import '@fontsource/barlow-condensed/700-italic.css';
import '@fontsource/barlow-condensed/800-italic.css';
import '@fontsource/barlow-condensed/900-italic.css';
import '@fontsource-variable/inter';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/700.css';
import './styles.css';
import { App } from './ui/app';

try {
  const app = new App();
  app.init();
} catch (error) {
  console.error(error);
  const loader = document.getElementById('loading-screen');
  if (loader) {
    loader.classList.add('is-error');
    loader.innerHTML = `<div class="loader-title">SUPER <span>FORMULA</span></div><p style="max-width:420px;text-align:center;color:#ffb4bb;padding:0 20px">The game could not start. Reload the page. If the problem stays, clear this site's storage and try again.</p>`;
  }
}
