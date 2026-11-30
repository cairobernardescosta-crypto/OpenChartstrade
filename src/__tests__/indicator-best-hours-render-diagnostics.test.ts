import {describe,expect,it,vi} from "vitest";
import {SessionCandlePrimitive,resolveBestHourTimestamps} from "../lib/indicator-sdk/renderer";
import {sessionRange} from "../lib/indicator-sdk/session";
import {indicatorSchema} from "../lib/indicator-sdk/schema";
import type {BestHoursAnalysis} from "../lib/indicator-sdk/best-hours";

const start=Date.UTC(2026,0,5,9)/1000;
const config=indicatorSchema.parse({
  sdk:1,id:"best-hours-render-diagnostic",name:"Best Hours render diagnostic",version:"1.0.0",
  kind:"session-candle",sessionSchedule:"manual",timezone:"UTC",open:"08:00",close:"11:00",
  days:[1,2,3,4,5],sessionMinutes:"session",bestHoursEnabled:true,bestHoursLabels:true,
});
const ranked:BestHoursAnalysis={
  period:7,timezone:"UTC",minimumObservations:3,insufficient:false,
  hours:[{hour:10,startLabel:"10:00",endLabel:"11:00",mean:3,median:3,standardDeviation:0,observations:3,observedDays:3,expectedDays:5,coverage:60,consistency:"stable",confidence:"moderate"}],
  ranking:[{hour:10,startLabel:"10:00",endLabel:"11:00",mean:3,median:3,standardDeviation:0,observations:3,observedDays:3,expectedDays:5,coverage:60,consistency:"stable",confidence:"moderate"}],
};

describe("Best Hours render failure diagnostics",()=>{
  it("identifies a null session range when the opening candle is missing",()=>{
    const incomplete=[{time:start+30*60,open:100,high:104,low:99,close:103,volume:1}];
    expect(sessionRange(incomplete,config,60,start+30*60)).toBeNull();
  });

  it("does not suppress ranked Best Hours lines and labels when the session range is null",()=>{
    const candle={time:start+30*60,open:100,high:104,low:99,close:103,volume:1};
    const nextCandle={time:start+90*60,open:103,high:106,low:102,close:105,volume:1};
    const candles=[candle,nextCandle];
    expect(sessionRange(candles,config,60,candle.time)).toBeNull();

    const context={
      save:vi.fn(),restore:vi.fn(),setLineDash:vi.fn(),beginPath:vi.fn(),
      moveTo:vi.fn(),lineTo:vi.fn(),stroke:vi.fn(),fillText:vi.fn(),
      fillRect:vi.fn(),
    };
    const timeScale={timeToCoordinate:(time:number)=>200+(Number(time)-candle.time)*0.1,getVisibleRange:()=>({from:candle.time,to:nextCandle.time})};
    const chart={timeScale:()=>timeScale};
    const series={
      data:()=>candles,priceToCoordinate:()=>100,
      subscribeDataChanged:vi.fn(),unsubscribeDataChanged:vi.fn(),
    };
    const primitive=new SessionCandlePrimitive(config,60,5000,candles as never,undefined,60,ranked,candles);
    primitive.attached({chart,series,requestUpdate:vi.fn()} as never);
    try{
      const target={useMediaCoordinateSpace:(callback:(arg:{context:any;mediaSize:{width:number;height:number}})=>void)=>callback({context,mediaSize:{width:600,height:300}})};
      const pane=primitive.paneViews()[0]!;
      pane.renderer().draw(target as never);
      expect(context.stroke).toHaveBeenCalled();
      expect(context.fillText).toHaveBeenCalled();
    }finally{
      primitive.detached();
    }
  });

  it("limits Best Hours occurrences to the visible chart time range",()=>{
    const day2=start+86400;
    const candle={time:start+30*60,open:100,high:104,low:99,close:103,volume:1};
    const nextCandle={time:start+90*60,open:103,high:106,low:102,close:105,volume:1};
    const laterCandle={time:day2+30*60,open:105,high:108,low:104,close:107,volume:1};
    const candles=[candle,nextCandle,laterCandle];
    const context={save:vi.fn(),restore:vi.fn(),setLineDash:vi.fn(),beginPath:vi.fn(),moveTo:vi.fn(),lineTo:vi.fn(),stroke:vi.fn(),fillText:vi.fn(),fillRect:vi.fn()};
    const timeScale={
      timeToCoordinate:(time:number)=>200+(Number(time)-candle.time)*0.1,
      getVisibleRange:()=>({from:candle.time,to:nextCandle.time}),
    };
    const chart={timeScale:()=>timeScale};
    const series={data:()=>candles,priceToCoordinate:()=>100,subscribeDataChanged:vi.fn(),unsubscribeDataChanged:vi.fn()};
    const primitive=new SessionCandlePrimitive(config,60,5000,candles as never,undefined,60,ranked,candles);
    primitive.attached({chart,series,requestUpdate:vi.fn()} as never);
    try{
      const target={useMediaCoordinateSpace:(callback:(arg:{context:any;mediaSize:{width:number;height:number}})=>void)=>callback({context,mediaSize:{width:600,height:300}})};
      primitive.paneViews()[0]!.renderer().draw(target as never);
      expect(context.stroke).toHaveBeenCalledTimes(1);
      expect(context.fillText).toHaveBeenCalledTimes(1);
      expect(context.moveTo.mock.calls[0]?.[0]).toBeCloseTo(380);
      expect(context.fillText.mock.calls[0]?.[1]).toBeCloseTo(384);
    }finally{primitive.detached();}
  });

  it("keeps a single occurrence through the repeated autumn DST hour and respects configured weekdays",()=>{
    const from=Date.UTC(2026,10,1,4)/1000,to=Date.UTC(2026,10,1,8)/1000;
    expect(resolveBestHourTimestamps(from,to,1,"America/New_York",[0])).toEqual([Date.UTC(2026,10,1,5)/1000]);
    expect(resolveBestHourTimestamps(from,to,1,"America/New_York",[1,2,3,4,5])).toEqual([]);
  });
});
