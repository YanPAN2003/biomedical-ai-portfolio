"use strict";

(() => {
    const root = document.querySelector("[data-study]");
    const study = root.dataset.study;
    const select = document.getElementById("bio-choice");
    const buttons = Array.from(document.querySelectorAll("[data-bio-mode]"));
    const canvases = ["a","b"].map(name => document.getElementById("bio-"+name));
    const labels = ["a","b"].map(name => document.getElementById("bio-"+name+"-label"));
    const evidence = document.getElementById("bio-evidence");
    const words = (en,zh) => window.PortfolioLocale.language === "zh" ? zh : en;
    const colors = {blue:"#255ea7", teal:"#007e75", rust:"#b4502f", grid:"#d9e3ee", ink:"#1d3b59", pale:"#b8c8d7"};
    let mode = buttons[0].dataset.bioMode;
    let data;

    function chart(canvas,x,y,labelX,labelY,ticksX,ticksY) {
        const bounds = canvas.getBoundingClientRect();
        const w = bounds.width, h = bounds.height;
        const scale = devicePixelRatio || 1;
        canvas.width = Math.round(w*scale);
        canvas.height = Math.round(h*scale);
        const ctx = canvas.getContext("2d");
        ctx.setTransform(scale,0,0,scale,0,0);
        ctx.font = "11px system-ui";
        const left = labelY ? 52 : 66, right = w-15, top = 13, bottom = h-42;
        const px = a => left + (a-x[0])/(x[1]-x[0])*(right-left);
        const py = a => bottom - (a-y[0])/(y[1]-y[0])*(bottom-top);
        function stroke(points,color,width=1,dash=[]) {
            ctx.beginPath();
            for (const [i,[a,b]] of points.entries()) {
                if (i===0) ctx.moveTo(px(a),py(b)); else ctx.lineTo(px(a),py(b));
            }
            ctx.strokeStyle=color; ctx.lineWidth=width; ctx.setLineDash(dash); ctx.stroke(); ctx.setLineDash([]);
        }
        const ticks = (range,n) => Array.from({length:n+1},(_,i)=>+(range[0]+(range[1]-range[0])*i/n).toFixed(2));
        ctx.fillStyle=colors.ink;
        ctx.textAlign="center";
        for (const t of ticksX || ticks(x,5)) {
            stroke([[t,y[0]],[t,y[1]]],colors.grid);
            ctx.fillText(String(t),px(t),bottom+14);
        }
        ctx.textAlign="right";
        for (const tick of ticksY || ticks(y,4)) {
            const [t, label] = Array.isArray(tick) ? tick : [tick,String(tick)];
            stroke([[x[0],t],[x[1],t]],colors.grid);
            ctx.fillText(label,left-5,py(t)+4);
        }
        ctx.textAlign="center";
        ctx.fillText(labelX,(left+right)/2,h-7);
        if (labelY) {
            ctx.save(); ctx.translate(13,(top+bottom)/2); ctx.rotate(-Math.PI/2);
            ctx.fillText(labelY,0,0); ctx.restore();
        }
        return {
            stroke,
            dot(a,b,color,r=4) { ctx.beginPath();ctx.arc(px(a),py(b),r,0,Math.PI*2);ctx.fillStyle=color;ctx.fill(); },
            band(a,b,color) { ctx.fillStyle=color;ctx.fillRect(px(a),top,px(b)-px(a),bottom-top); },
        };
    }

    function mass() {
        const picked = Number(select.value);
        const candidate = data[mode][picked];
        labels[0].textContent=words("A · Observed centroid spectrum","A · 实测质心谱");
        labels[1].textContent=words("B · Candidate mass × charge evidence","B · 候选质量与电荷态匹配");
        const spec=chart(canvases[0],[1600,2820],[0,1],"m/z",words("Relative intensity","相对强度"),[1600,1800,2000,2200,2400,2600,2800]);
        for(const [mz,intensity] of data.peaks) {
            const adjusted = mode==="raw" ? mz : mz/(1+data.ppm*1e-6);
            if(adjusted>=1600 && adjusted<=2820) spec.stroke([[adjusted,0],[adjusted,intensity]],colors.pale);
        }
        for(const match of candidate.matches) spec.stroke([[match.mz,0],[match.mz,match.height]],colors.teal,2.2);
        const min=data[mode][0].mass-20,max=data[mode].at(-1).mass+20;
        const support=chart(canvases[1],[9.5,16.5],[min,max],words("Charge state","电荷态"),words("Mass (Da)","质量 (Da)"),
            [10,11,12,13,14,15,16], data[mode].map(item=>item.mass));
        for(const [i,item] of data[mode].entries()) {
            if(i===picked) support.stroke([[9.5,item.mass],[16.5,item.mass]],colors.blue,1,[4,3]);
            for(const m of item.matches) support.dot(m.z,item.mass,item.accepted?colors.teal:colors.rust,i===picked?5:3);
        }
        const state = candidate.accepted ? words("Accepted","接受") : words("Withheld","暂缓归属");
        const charges = candidate.matches.map(m=>m.z+"+ ("+m.error+" ppm)").join(" · ");
        evidence.textContent = candidate.mass+" Da · "+state+" · "+words("Longest consecutive ladder","最长连续电荷阶梯")+" "+
            candidate.run+" · "+(charges || words("No peaks within tolerance","误差范围内无匹配峰"));
    }

    function binding() {
        const idx=Number(select.value), s=data.surfaces[mode], y=s.measured[idx], fit=s.prediction[idx];
        const error=y.map((v,i)=>v-fit[i]);
        const yHi=Math.max(20,Math.ceil(Math.max(...y,...fit)/10)*10+2);
        const spread=Math.max(2,Math.ceil(Math.max(...error.map(Math.abs))));
        labels[0].textContent=words("A · Recorded response (solid) and prediction (dashed)","A · 模拟读数（实线）和预测（虚线）");
        labels[1].textContent=words("B · Residual by time · observed − predicted","B · 时序残差 · 观测减预测");
        const time=words("Time (s)","时间 (s)");
        const plot=chart(canvases[0],[0,170],[-2,yHi],time,words("Response (RU)","响应 (RU)"),[0,40,80,120,160]);
        const residual=chart(canvases[1],[0,170],[-spread,spread],time,words("Residual (RU)","残差 (RU)"),[0,40,80,120,160]);
        plot.band(data.phase_change,170,"#e4effa");
        residual.band(data.phase_change,170,"#e4effa");
        plot.stroke(data.times.map((t,i)=>[t,y[i]]),colors.blue,2);
        plot.stroke(data.times.map((t,i)=>[t,fit[i]]),colors.teal,2,[4,3]);
        residual.stroke([[0,0],[170,0]],colors.ink,.8);
        residual.stroke(data.times.map((t,i)=>[t,error[i]]),colors.rust,1.7);
        const rmse=Math.sqrt(error.reduce((sum,v)=>sum+v*v,0)/error.length).toFixed(3);
        evidence.textContent=data.concentrations[idx]+" nM · "+(idx===data.held ?
            words("Held out during fitting","拟合时留出") : words("Used during fitting","参与拟合"))+
            " · RMSE "+rmse+" RU · "+words("Apparent Kᴅ","表观 Kᴅ")+" "+s.apparent_kd+" nM";
    }

    function sec() {
        const lot=data.lots.find(l=>l.arm===mode&&l.lot===Number(select.value)), last=lot.visits.at(-1);
        labels[0].textContent=words("A · Longitudinal chromatograms · offset by week","A · 纵向色谱瀑布图 · 按周错开");
        labels[1].textContent=words("B · Paired change · bootstrap intervals","B · 批次配对变化与自助区间");
        const retention=chart(canvases[0],[3.8,8.5],[0,2.9],words("Retention (min)","保留时间 (min)"),
            words("Response + offset","响应 + 偏移"),[4,5,6,7,8]);
        const x=data.x;
        retention.band(data.early-.46,data.early+.46,"#eaf1f8");
        retention.band(data.early+last.aligned_center-.46,data.early+last.aligned_center+.46,"#dcf2ed");
        const sweep=["#3b5c83","#365e99","#2d7e9b","#277d80","#046961"];
        for (const [i,visit] of lot.visits.entries()) retention.stroke(x.map((t,j)=>[t,visit.trace[j]+i*.24]),sweep[i],1.6);
        const stats=chart(canvases[1],[-2.5,4],[0,3],words("Change (percentage points)","变化（百分点）"),"",
            [-2,-1,0,1,2,3,4],[[2,words("Fixed","固定窗")],[1,words("Aligned","对齐窗")]]);
        stats.stroke([[0,0],[0,3]],colors.ink,1,[4,4]);
        for (const [i,method] of ["fixed","aligned"].entries()) {
            const y=2-i, summary=data.deltas[mode][method], color=i?colors.teal:colors.blue;
            stats.stroke([[summary.interval[0],y],[summary.interval[1],y]],color,3);
            for (const end of summary.interval) stats.stroke([[end,y-.075],[end,y+.075]],color,1);
            stats.dot(summary.mean,y,color,5);
        }
        const arm=data.deltas[mode];
        evidence.textContent=words("Pale band: fixed window · Green band: aligned week 4 window","浅蓝：固定积分窗 · 绿色：第 4 周对齐窗")+
            " · "+words("Fixed","固定")+" "+arm.fixed.mean+" pp · "+words("Aligned","对齐")+" "+arm.aligned.mean+" pp";
    }

    const render = () => {
        if (!data) return;
        root.dataset.view = mode;
        document.title = words(root.querySelector("h1 .bio-en").textContent,root.dataset.titleZh)+" | "+words("Yan Pan","潘彦");
        if(study==="intact-mass") mass(); else if(study==="sensorgram-review") binding(); else sec();
    };

    buttons.forEach(button=>button.addEventListener("click",()=>{
        mode=button.dataset.bioMode;
        buttons.forEach(item=>item.setAttribute("aria-pressed",String(item===button)));
        render();
    }));
    select.addEventListener("change",render);
    window.addEventListener("portfolio:language",render);
    fetch("results.json").then(response=>{
        if(!response.ok) throw new Error("Evidence unavailable");
        return response.json();
    }).then(report=>{
        data=report;
        let options;
        if(study==="intact-mass") options=report.calibrated.map((item,i)=>new Option(item.mass+" Da",String(i)));
        else if(study==="sensorgram-review") options=report.concentrations.map((c,i)=>new Option(c+" nM",String(i)));
        else options=report.lots.filter(l=>l.arm==="shift").map(l=>new Option(l.lot,String(l.lot)));
        select.replaceChildren(...options);
        select.value=study==="sensorgram-review"?report.held:1;
        select.disabled=false;
        new ResizeObserver(render).observe(canvases[0]);
        render();
    }).catch(()=>{
        evidence.textContent=words("Interactive evidence could not load. The static figure is available below.","交互证据暂未载入，下方仍可查看静态图。");
    });

    if (study === "sec-stability") {
        const scenario = document.getElementById("sec-challenge-choice");
        const lot = document.getElementById("sec-challenge-lot");
        const model = document.getElementById("sec-model");
        const residual = document.getElementById("sec-residual");
        const status = document.getElementById("sec-challenge-evidence");
        const variants = {
            shift: ["Retention drift only","仅保留时间漂移"],
            curved_baseline: ["Curved baseline","基线弯曲"],
            overlap: ["Early peak shifts toward monomer","早峰向单体峰移动"],
            unexpected_peak: ["Unexpected separated peak","出现额外分离峰"],
            low_signal: ["Low signal recovery","信号回收偏低"],
            coelution: ["Exact coelution","完全共洗脱"],
        };
        const reasons = {
            retention: ["Retention shift","保留时间偏移"],
            signal: ["Low fitted area","拟合面积过低"],
            negative_area: ["Nonpositive peak area","峰面积非正"],
            residual: ["Structured residual","拟合残差过大"],
        };
        let stress;
        function showStress() {
            if (!stress) return;
            document.getElementById("sec-model-title").textContent = words("A · Trace (solid) and reference fit (dashed)","A · 色谱曲线（实线）与参考拟合（虚线）");
            document.getElementById("sec-residual-title").textContent = words("B · Residual by retention time","B · 按保留时间对照残差");
            const row = stress.scenarios[scenario.value].rows[Number(lot.value)];
            const time = words("Retention (min)","保留时间（分钟）");
            const ymax = Math.max(.55,Math.ceil(Math.max(...row.observed)*4)/4);
            const fitted = chart(model,[3.8,8.5],[0,ymax],time,words("Response","响应"),[4,5,6,7,8]);
            const error = row.observed.map((y,i)=>y-row.model[i]);
            const span = Math.max(.01,Math.ceil(Math.max(...error.map(Math.abs))*100)/100);
            const diff = chart(residual,[3.8,8.5],[-span,span],time,words("Residual","残差"),[4,5,6,7,8]);
            fitted.stroke(stress.x.map((t,i)=>[t,row.observed[i]]),colors.blue,2);
            fitted.stroke(stress.x.map((t,i)=>[t,row.model[i]]),colors.rust,1.7,[4,3]);
            diff.stroke([[3.8,0],[8.5,0]],colors.ink,1,[4,3]);
            diff.stroke(stress.x.map((t,i)=>[t,error[i]]),colors.rust,1.5);
            status.textContent = row.reasons.length ?
                words("Withhold","暂缓报告")+" · "+row.reasons.map(reason=>words(...reasons[reason])).join(" · ") :
                words("Reported","通过报告门槛")+" · "+words("Estimated","估计值")+" "+row.ratio+"% · "+words("Known input","已知真值")+" "+row.truth+"%";
        }
        scenario.addEventListener("change",showStress);
        lot.addEventListener("change",showStress);
        window.addEventListener("portfolio:language",()=>{
            for (const option of scenario.options) option.textContent = words(...variants[option.value]);
            showStress();
        });
        for (const option of scenario.options) option.textContent = words(...variants[option.value]);
        fetch("stress.json").then(response=>{
            if (!response.ok) throw Error("Challenge unavailable");
            return response.json();
        }).then(report=>{
            stress = report;
            lot.replaceChildren(...report.scenarios.shift.rows.map((_,i)=>new Option(i+1,i)));
            new ResizeObserver(showStress).observe(model);
            showStress();
        }).catch(()=>{
            status.textContent = words("The challenge traces could not load. See the table and JSON below.","挑战曲线未能加载，可查看下方表格与 JSON。");
        });
    }
})();
