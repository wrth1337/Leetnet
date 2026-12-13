// Preloaded into the app server of `npm run docs:screenshots`: its clock starts at LEETNET_DEMO_NOW and runs from
// there, so every run of the screenshots shows the same times. Dates built from a value stay what they are.
import process from 'node:process';

const RealDate = Date;
const offset = RealDate.parse(process.env.LEETNET_DEMO_NOW) - RealDate.now();
const now = () => RealDate.now() + offset;

globalThis.Date = new Proxy(RealDate, {
  construct: (target, args, newTarget) => Reflect.construct(target, args.length ? args : [now()], newTarget),
  apply: () => new RealDate(now()).toString(),
  get: (target, key, receiver) => (key === 'now' ? now : Reflect.get(target, key, receiver)),
});
