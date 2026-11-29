import { BaseScene } from './BaseScene.js';
import { SCENES, MUSIC, SFX, VERSION, AMB, WORLD } from '../config/constants.js';

const REPO_URL = 'https://github.com/Makedonskiyy/grandpa-garage';
import { el } from '../ui/dom.js';
import { webButton } from '../ui/components.js';
import { openSettings } from '../ui/SettingsPanel.js';
import { openHowTo } from '../ui/HowToPanel.js';
import { audio } from '../systems/AudioManager.js';
import { resetGame, continueGame, gameState } from '../gameState.js';
import { hasSave } from '../systems/save.js';
import { icon } from '../ui/icons.js';
import { t } from '../systems/strings.js';

/**
 * Меню (ТЗ 3.3): пиксельный фон гаражного кооператива, логотип слева вверху,
 * под ним внизу слева столбик кнопок той же ширины, что и логотип (сетка 8 px):
 * главная «Начать игру» в цвет ушанки, остальные — тёмные.
 */
export class MenuScene extends BaseScene {
  constructor() {
    super(SCENES.MENU);
  }

  create() {
    this.enter();
    audio.playMusic(MUSIC.MENU);
    this.ambience = AMB.COOP;
    audio.playAmbience(this.ambience);

    this.add.image(0, 0, 'bg_menu').setOrigin(0).setDisplaySize(WORLD.width, WORLD.height);

    this.ui.append(
      el('div', { class: 'ui-abs menu-shade' }),
      el('img', {
        class: 'ui-abs menu-logo',
        src: 'assets/images/ui/logo.svg',
        alt: t('menu.title'),
        draggable: 'false',
      }),
      el('div', { class: 'ui-abs menu-actions' }, [
        ...(hasSave()
          ? [
              webButton(t('menu.continue'), () => this.#continue(), {
                variant: 'primary',
                icon: 'play',
                className: 'menu-btn menu-btn--main',
                clickSfx: SFX.CONFIRM,
              }),
              webButton(t('menu.newGame'), () => this.#play(), {
                variant: 'dark',
                icon: 'restart',
                className: 'menu-btn',
                clickSfx: SFX.CONFIRM,
              }),
            ]
          : [
              webButton(t('menu.play'), () => this.#play(), {
                variant: 'primary',
                icon: 'play',
                className: 'menu-btn menu-btn--main',
                clickSfx: SFX.CONFIRM,
              }),
            ]),
        webButton(t('menu.howTo'), () => openHowTo(), {
          variant: 'dark',
          icon: 'help',
          className: 'menu-btn',
        }),
        webButton(t('menu.settings'), () => openSettings(), {
          variant: 'dark',
          icon: 'gear',
          className: 'menu-btn',
        }),
      ]),
      el('div', { class: 'ui-abs version', text: t('menu.version', { version: VERSION }) }),
      // Ссылка на код игры: иконка в правом верхнем углу, открывается в новой вкладке.
      el(
        'a',
        {
          class: 'ui-abs wbtn wbtn--dark wbtn--icon menu-github',
          href: REPO_URL,
          target: '_blank',
          rel: 'noopener',
          title: t('menu.github'),
          'aria-label': t('menu.github'),
        },
        [icon('github')],
      ),
    );
  }

  #play() {
    resetGame();
    this.goTo(SCENES.INTRO);
  }

  /** Продолжить с сохранения: в гараж, к текущему заезду (интро уже было). */
  #continue() {
    if (!continueGame()) return this.#play();
    this.goTo(gameState.flags.introSeen ? SCENES.GARAGE : SCENES.INTRO);
  }
}
