// A single MatchScene before any career is installed. The title stays mounted
// until Mick calls, so a failure cannot boot, hold or advance a league week.
import Phaser from 'phaser';
import { requestedPlayerArt } from '../../labs/playerArt';
import { fixtureArt } from '../../labs/art/trial/playerArtTrial';
import { bus } from '../../core/events';
import { AudioEngine } from '../../fx/audio';
import { stopTitleMusic } from '../../fx/titleMusic';
import { callResultText } from '../../match/league/calls';
import { NINES } from '../../match/league/rules';
import { PRESET_LABEL } from '../../match/league/presets';
import type { LivePlayback } from '../../match/view/livePlayback';
import { Broadcast, compatibleFinal } from '../../prologue/broadcast';
import { finalFixture } from '../../prologue/final';
import type { FinalChoices, Prologue } from '../../prologue/session';
import { MatchScene } from '../../scenes/MatchScene';
import { densityScaleConfig, trackDensity } from '../../world/density';
import { PORTRAIT_QUERY } from '../orientation';
import { showBiff, type BiffHandle } from '../../match/biff/dialog';
import { showEnding } from './ending';
import type { ProloguePage } from './entry';
import { matchCard, type MatchCard } from './matchCard';

const KEY = 'GrandFinalWeek';

export function showGrandFinal(page:ProloguePage, run:Prologue, failed:(message:string)=>void) {
  const broadcast = new Broadcast(run);
  const stale = !compatibleFinal(run);
  if (!broadcast.start()) { failed(broadcast.error); return; }
  stopTitleMusic(); // the final has its own crowd and calls
  const title = page.main.closest<HTMLElement>('[data-nrl-title]')!;
  const w = broadcast.week;
  const portrait = matchMedia(PORTRAIT_QUERY);
  const mixer = {volume:.55,muted:false};
  let audio:AudioEngine | undefined;
  try {
    audio = new AudioEngine(undefined,mixer);
    void audio.resume();
  } catch { /* The final is playable with audio unavailable. */ }

  class FinalScene extends MatchScene {
    private match!:LivePlayback;
    private card:MatchCard | undefined;
    private biff:BiffHandle | undefined;
    private leaving = false;
    private underReview = false;
    private portrait = false;

    constructor() { super(KEY); }

    override create() {
      super.create();
      this.backBtn?.remove();
      this.backBtn = null;
      const size = requestedPlayerArt(location.search, false);
      const renderer = typeof size === 'number' ? fixtureArt(size, false) : undefined;
      const opts = broadcast.options();
      this.match = this.watchScenario({
        ...opts,
        ...(renderer ? { art: {
          view: renderer.createView(this, { home: w.home, away: w.away }),
          onStep: renderer.onStep,
        } } : {}),
      }, w.calls, () => this.pauseGame());
      const offSound = bus.on('match:event', ev => audio?.onMatchEvent(ev));
      const offPenalty = bus.on('match:penalty', () => audio?.onPenalty());
      const offCatch = bus.on('match:kick-caught', () => audio?.onKickCaught());
      const offBreak = bus.on('match:clean-break', () => audio?.onCleanBreak());
      const unlock = () => { void audio?.resume(); };
      const park = () => { if (!this.leaving && this.match.canPark()) this.match.saveProgress(); };
      const hide = () => { if (document.hidden) park(); };
      window.addEventListener('pointerdown',unlock);
      window.addEventListener('pagehide',park);
      document.addEventListener('visibilitychange',hide);
      this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
        offSound(); offPenalty(); offCatch(); offBreak();
        window.removeEventListener('pointerdown',unlock);
        window.removeEventListener('pagehide',park);
        document.removeEventListener('visibilitychange',hide);
        this.card?.close();
        this.biff?.close();
        audio?.dispose(2); // the crowd is still reacting to the result
        title.style.removeProperty('display');
        this.game.destroy(true);
        if (broadcast.run.result) showEnding(page,broadcast.run);
        else page.leave();
      });
      title.style.display = 'none';
      if (stale) this.pauseGame('Saturday’s rules have changed. We’ll replay the final with your five decisions intact.');
    }

    override update(time:number,delta:number) {
      if (this.leaving || !this.match) return;
      // The title owns the landscape guard, this temporary game owns its loop.
      if (document.hidden || portrait.matches) { this.portrait = true; return; }
      if (this.portrait) { this.portrait = false; this.scale.refresh(); delta = 0; }
      super.update(time,delta);
      if (this.card || this.biff || this.underReview) return;
      if (this.match.finished) { this.fullTime(); return; }
      if (broadcast.error) { this.pauseGame(broadcast.error); return; }
      const {sim} = broadcast;
      const moment = sim.moment;
      if (!moment) return;
      this.toggleTray(false);
      this.match.hold();
      if (moment === 'fight') {
        this.biff = showBiff({
          prompt:sim.pendingScuffle!, home:w.home, away:w.away, side:'home',
          sound:kind => audio?.playSfx(kind),
          save:winner => this.match.recordScuffle(winner),
          resume:() => { this.biff = undefined; this.match.release(); },
        });
        return;
      }
      const scoreboard = 'Redcliffe ' + sim.points.home + ' – ' + sim.points.away + ' Southport';
      if (moment === 'move') {
        const label = w.drill.play.name;
        this.card = matchCard('move','Grand Final  /  Next play  /  35 m out',
          w.wing.name + ' · Hitman!',
          'The skipper’s hit shook it loose. ' + w.centre.name + ' pounced. ' + w.radio.callback,
          'Here’s the gap we saw on Thursday. Call ' + label + ' or let ' + w.half.name + ' read it.',
          [['call',label+' ▸',() => this.answer('move','call')],
            ['play-on','Play it by ear',() => this.answer('move','play-on')]]);
      } else if (moment === 'half') {
        const facts = sim.halfReport;
        const verdict = sim.verdicts.find(v => v.side === 'home' && v.call === 'set-play' && v.play === w.drill.play.id);
        const alternative = PRESET_LABEL[sim.alternative.attack];
        const report = verdict ? ' '+callResultText(verdict)+'.' : '';
        this.card = matchCard('half','Half-time  /  '+scoreboard,PRESET_LABEL[w.plan.attack]+' attack',
          w.matchUp+' We’ve had '+facts.wide+' carries wide and '+facts.middle+' through the middle.'+report,
          facts.tired+' is down to '+facts.legs+'% legs. Stick with it or '+(sim.alternative.attack === 'grind'
            ? 'send the big blokes up the middle?' : 'get it out to '+w.wing.name+'?'),
          [['stick','Stick with it ▸',() => this.answer('plan','stick')],
            ['switch','Switch to '+alternative,() => this.answer('plan','switch')]]);
      } else {
        const margin = sim.points.home - sim.points.away;
        const lead = margin === 0 ? 'All square.' : 'We’re ' + Math.abs(margin) + (margin < 0 ? ' behind.' : ' in front.');
        const log = sim.incidentLog.decision!;
        const lift = log.winner === 'draw' ? 'No lift.' : (log.winner === 'home' ? 'Redcliffe' : 'Southport')+' get the lift.';
        const info = sim.pendingScuffle!;
        const left = Math.ceil(NINES.halfMinutes*120 - sim.matchSeconds);
        const timeLeft = Math.floor(left/60)+':'+String(left%60).padStart(2,'0')+' left';
        this.card = matchCard('penalty',timeLeft+'  /  '+scoreboard,'Penalty · 19 m out',
          info.away.name+' went high on '+info.home.name+'. Both in the bin. Eight a side. '+lift,
          lead+' '+sim.shotTaker+' can '+(margin === -2 ? 'square it up' : 'have a shot')+
            ', or we can have a crack at the line while their big bloke’s off.',
          [['goal','Take the two ▸',() => this.answer('penalty','goal')],
            ['tap','Tap and go',() => this.answer('penalty','tap')]]);
      }
    }

    private answer<K extends keyof FinalChoices>(key:K,value:Required<FinalChoices>[K]) {
      if (!broadcast.choose(key,value,() => this.match.saveProgress())) {
        this.card?.error(broadcast.error || 'The match changed. Resume from Careers.');
        return;
      }
      this.resumeGame();
    }

    private resumeGame() {
      this.card?.close();
      this.card = undefined;
      this.match.release();
    }

    private pauseGame(reason = '') {
      if (this.leaving || this.card || this.biff || this.match.finished) return;
      this.toggleTray(false);
      this.match.hold();
      const retry = (exit:boolean) => {
        if (!this.match.saveProgress()) { this.card?.error(broadcast.error); return; }
        if (exit) this.leaveMatch();
        else this.resumeGame();
      };
      const sound: [string,string,()=>void] = ['sound',mixer.muted ? 'Sound on' : 'Mute',() => {
        mixer.muted = !mixer.muted;
        audio?.applyMasterGain();
        this.card?.close();
        this.card = undefined;
        this.match.release();
        this.pauseGame(reason);
      }];
      this.card = matchCard('pause','Premier League  /  Grand Final','Match paused',
        reason || 'COACH opens your calls and plays. Tap the speed to cycle from 1× to 8×. The match stops for your big decisions.',
        '', [['resume',broadcast.error ? 'Retry save' : 'Resume ▸',() => retry(false)],
          ...(audio?.available ? [sound] : []), ['exit','Save & exit',() => retry(true)]]);
    }

    private fullTime() {
      const tries = this.match.recordedEvents.filter(e => e.kind === 'try' &&
        e.teamId === w.home.clubId && e.player === w.centre.name).length;
      if (!broadcast.finish(tries)) {
        this.card = matchCard('retry','Full time','Keep the result',broadcast.error,'',
          [['retry','Retry save',() => { this.card?.close(); this.card = undefined; this.fullTime(); }]]);
        return;
      }
      this.underReview = true;
      audio?.playSfx(broadcast.run.result!.won ? 'goal' : 'miss');
      this.time.delayedCall(1250,() => this.leaveMatch());
    }

    private leaveMatch() {
      if (this.leaving) return;
      this.leaving = true;
      this.scene.stop();
    }
  }

  const game = new Phaser.Game({
    type:Phaser.AUTO, parent:'game-root', backgroundColor:'#101a30', pixelArt:true,
    roundPixels:true, scale:densityScaleConfig(), scene:[],
  });
  trackDensity(game);
  game.scene.add(KEY,FinalScene,true,{
    home:w.home, away:w.away, weather:'clear', fixture:finalFixture(),
  });
}
