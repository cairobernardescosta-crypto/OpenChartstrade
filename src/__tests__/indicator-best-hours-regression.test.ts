import {describe,expect,it,vi} from "vitest";
import {SessionCandlePrimitive} from "../lib/indicator-sdk/renderer";
import {analyzeBestHours,isBestHoursRankingValid,type BestHoursAnalysis} from "../lib/indicator-sdk/best-hours";
import {indicatorSchema} from "../lib/indicator-sdk/schema";
import type {CandleData} from "../lib/indicators";

const hour=3600;
const utc=(day:number,hourOfDay:number)=>Date.UTC(2026,0,day,hourOfDay)/1000;
const bar=(time:number):CandleData=>({time,open:100,high:104,low:100,close:103,volume:1});
const config=indicatorSchema.parse({
  sdk:1,id:"best-hours-regression",name:"Best Hours regression",version:"1.0.0",
  kind:"session-candle",sessionSchedule:"manual",timezone:"UTC",
  open:"08:00",close:"11:00",days:[1,2,3,4,5],bestHoursEnabled:true,
  bestHoursLabels:true,bestHoursPeriod:7,bestHoursCount:1,
});
const history=[bar(utc(5,10)),bar(utc(6,10)),bar(utc(7,10))];
const ranked:BestHoursAnalysis={
  period:7,timezone:"UTC",minimumObservations:3,insufficient:false,
  hours:[{hour:10,startLabel:"10:00",endLabel:"11:00",mean:4,median:4,standardDeviation:0,observations:3,observedDays:3,expectedDays:5,coverage:60,consistency:"stable",confidence:"moderate"}],
  ranking:[{hour:10,startLabel:"10:00",endLabel:"11:00",mean:4,median:4,standardDeviation:0,observations:3,observedDays:3,expectedDays:5,coverage:60,consistency:"stable",confidence:"moderate"}],
};

function draw(configured:typeof config,bars:CandleData[],sourceSeconds:number){
  const coordinates=new Map(bars.map((candle,index)=>[candle.time,100+index*100]));
  const strokes:Array<{color:string;width:number;alpha:number}>=[];
  const dashes:number[][]=[];
  const context:any={
    globalAlpha:1,strokeStyle:"#000000",fillStyle:"#000000",lineWidth:1,
    save:vi.fn(),restore:vi.fn(),beginPath:vi.fn(),moveTo:vi.fn(),lineTo:vi.fn(),
    fillRect:vi.fn(),fillText:vi.fn(),
    setLineDash:vi.fn((dash:number[])=>dashes.push([...dash])),
    stroke:vi.fn(()=>strokes.push({color:context.strokeStyle,width:context.lineWidth,alpha:context.globalAlpha})),
  };
  const first=bars[0]!.time,last=bars[bars.length-1]!.time;
  const timeScale={
    timeToCoordinate:(time:number)=>coordinates.get(Number(time))??null,
    getVisibleRange:()=>({from:first,to:last}),
  };
  const chart={timeScale:()=>timeScale};
  const series={data:()=>bars,priceToCoordinate:()=>100,subscribeDataChanged:vi.fn(),unsubscribeDataChanged:vi.fn()};
  const primitive=new SessionCandlePrimitive(configured,sourceSeconds,5000,bars as never,undefined,60,ranked,history);
  primitive.attached({chart,series,requestUpdate:vi.fn()} as never);
  try{
    const target={useMediaCoordinateSpace:(callback:(arg:{context:any;mediaSize:{width:number;height:number}})=>void)=>callback({context,mediaSize:{width:600,height:300}})};
    primitive.paneViews()[0]!.renderer().draw(target as never);
  }finally{primitive.detached();}
  return {strokes,dashes,context};
}

describe("Best Hours regression protection",()=>{
  it("draws Best Hours together with a valid session candle",()=>{
    const day=Date.UTC(2026,0,5)/1000;
    const bars=[bar(day+8*hour),bar(day+9*hour+30*60),bar(day+10*hour+30*60)];
    const result=draw(config,bars,60);
    expect(result.strokes.some(stroke=>stroke.color===config.bestHoursLineColor)).toBe(true);
    expect(result.context.fillRect).toHaveBeenCalled();
    expect(result.context.fillText).toHaveBeenCalled();
  });

  it("does not validate a ranking when the available 1h history is incomplete",()=>{
    const cutoff=Date.UTC(2026,0,8,12)/1000;
    const incomplete=[bar(utc(5,10)),bar(utc(6,10))];
    const analysis=analyzeBestHours(incomplete,config,7,cutoff);
    expect(analysis.insufficient).toBe(true);
    expect(analysis.ranking).toEqual([]);
    expect(isBestHoursRankingValid(analysis,config,incomplete)).toBe(false);
  });

  it.each([
    {name:"1 minute",seconds:60,from:9*3600+59*60,to:10*3600+60},
    {name:"5 minutes",seconds:300,from:9*3600+55*60,to:10*3600+5*60},
    {name:"15 minutes",seconds:900,from:9*3600+45*60,to:10*3600+15*60},
  ])("projects the same ranked hour on a $name chart",({seconds,from,to})=>{
    const day=Date.UTC(2026,0,5)/1000;
    const bars=[bar(day+from),bar(day+to)];
    const result=draw(config,bars,seconds);
    expect(result.strokes).toHaveLength(1);
    expect(result.strokes[0]?.color).toBe(config.bestHoursLineColor);
    expect(result.strokes[0]?.width).toBe(config.bestHoursLineWidth);
    expect(result.strokes[0]?.alpha).toBe(config.bestHoursOpacity);
    expect(result.context.moveTo.mock.calls[0]?.[0]).toBeCloseTo(150);
  });

  it.each([
    {style:"solid" as const,dash:[]},
    {style:"dashed" as const,dash:[6,4]},
    {style:"dotted" as const,dash:[2,3]},
  ])("renders the configured $style line with the selected color, thickness and opacity",({style,dash})=>{
    const configured=indicatorSchema.parse({
      ...config,bestHoursLineColor:"#123456",bestHoursLineWidth:4,
      bestHoursOpacity:0.35,bestHoursLineStyle:style,
    });
    const day=Date.UTC(2026,0,5)/1000;
    const result=draw(configured,[bar(day+9*3600+30*60),bar(day+10*3600+30*60)],60);
    expect(result.strokes).toEqual([{color:"#123456",width:4,alpha:0.35}]);
    expect(result.dashes).toContainEqual(dash);
  });

  it("does not draw a Best Hours line when the ranking belongs to another period",()=>{
    const wrongPeriod={...ranked,period:15 as const};
    const day=Date.UTC(2026,0,5)/1000;
    const bars=[bar(day+9*3600+30*60),bar(day+10*3600+30*60)];
    const coordinates=new Map(bars.map((candle,index)=>[candle.time,100+index*100]));
    const context:any={globalAlpha:1,strokeStyle:"#000",lineWidth:1,save:vi.fn(),restore:vi.fn(),setLineDash:vi.fn(),beginPath:vi.fn(),moveTo:vi.fn(),lineTo:vi.fn(),stroke:vi.fn(),fillRect:vi.fn(),fillText:vi.fn()};
    const timeScale={timeToCoordinate:(time:number)=>coordinates.get(Number(time))??null,getVisibleRange:()=>({from:bars[0]!.time,to:bars[1]!.time})};
    const series={data:()=>bars,priceToCoordinate:()=>100,subscribeDataChanged:vi.fn(),unsubscribeDataChanged:vi.fn()};
    const primitive=new SessionCandlePrimitive(config,60,5000,bars as never,undefined,60,wrongPeriod,history);
    primitive.attached({chart:{timeScale:()=>timeScale},series,requestUpdate:vi.fn()} as never);
    try{
      const target={useMediaCoordinateSpace:(callback:(arg:{context:any;mediaSize:{width:number;height:number}})=>void)=>callback({context,mediaSize:{width:600,height:300}})};
      primitive.paneViews()[0]!.renderer().draw(target as never);
      expect(context.stroke).not.toHaveBeenCalled();
    }finally{primitive.detached();}
  });
});
