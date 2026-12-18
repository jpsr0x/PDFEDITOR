// Edición local sobre bloques Tm + texto hexadecimal. La selección del campo,
// la protección de fechas y la validación de la copia siguen en processPass5.
const DateStreams541 = (()=>{
  const {PDFName,PDFArray,PDFRawStream,StandardFontEmbedder,decodePDFRawStream}=PDFLib;
  const nombre = s => PDFName.of(s);
  const campo = (dict, key) => dict?.lookup(nombre(key));
  const leer = stream => new TextDecoder('latin1').decode(decodePDFRawStream(stream).decode());
  const hex = s => Array.from(s,c => {
    if (c.charCodeAt(0)>255) throw Error('Glifo fuera de WinAnsi.');
    return c.charCodeAt(0).toString(16).padStart(2,'0');
  }).join('');
  const nfmt = x => String(+x.toFixed(5));
  const fuentes = new Map();
  // Para Type0 solo leemos dígitos con bfchar explícito. Nunca se inventa un CID.
  function fuente(page, key) {
    const obj = campo(campo(page.node.Resources(),'Font'),key);
    const base = String(campo(obj,'BaseFont')).slice(1);
    const enc = String(campo(obj,'Encoding'));
    if (['Helvetica','Helvetica-Bold'].includes(base) && String(campo(obj,'Subtype')) === '/Type1' &&
        enc==='/WinAnsiEncoding' && !campo(obj,'ToUnicode') && !campo(obj,'Widths') && !campo(obj,'FontDescriptor')) {
      if (!fuentes.has(base)) fuentes.set(base, StandardFontEmbedder.for(base));
      const font = fuentes.get(base);
      return {key,base,decode: h => h.match(/../g).map(c=>String.fromCharCode(parseInt(c,16))).join(''),
              width: (s,z) => [...s].reduce((a,c)=>a+font.widthOfTextAtSize(c,z),0)};
    }
    if (enc !== '/Identity-H' || !/^[A-Z]{6}\+Arial(?:-Bold)?MT$/.test(base)) return;
    const cmap = campo(obj,'ToUnicode');
    if (!(cmap instanceof PDFRawStream)) return;
    const map = new Map();
    for (const block of leer(cmap).matchAll(/beginbfchar([\s\S]*?)endbfchar/g))
      for (const m of block[1].matchAll(/<([a-f\d]{4})>\s*<003(\d)>/gi)) map.set(m[1].toLowerCase(),m[2]);
    const cid = campo(obj,'DescendantFonts')?.lookup(0);
    const widths = campo(cid,'W');
    const width = code => {
      if (widths) for (let i=0;i<widths.size();) {
        const start = widths.lookup(i++).asNumber(), next = widths.lookup(i++);
        if (next instanceof PDFArray) {
          if (code>=start && code<start+next.size()) return next.lookup(code-start).asNumber();
        } else {
          const value = widths.lookup(i++).asNumber();
          if (code>=start && code<=next.asNumber()) return value;
        }
      }
      return campo(cid,'DW')?.asNumber() ?? 1000;
    };
    const digits=new Map();
    for (const [code,digit] of map) {
      if (width(parseInt(code,16))!==556) return;
      digits.set(digit,digits.has(digit)?null:code);
    }
    const descriptor=campo(cid,'FontDescriptor');
    const metrics=['Ascent','Descent','CapHeight','FontBBox','StemV','Flags','ItalicAngle','FontWeight'].map(k=>campo(descriptor,k));
    const signature=campo(descriptor,'FontFile2') instanceof PDFRawStream &&
      String(campo(cid,'CIDToGIDMap'))==='/Identity' && metrics.every(Boolean)
      ? [base.slice(7),...metrics].join('|') : null;
    return {key,base,cid:true,digits,signature,decode: h=>h.length%4?'?':h.match(/..../g).map(c=>map.get(c.toLowerCase())??'?').join(''),
            width: (s,z)=>s.length*0.556*z};
  }

  // Cada campo debe estar en un flujo aislado y fijar el estado de texto.
  // Si hay una matriz, recorte, imagen u operador desconocido se omite TODO el flujo.
  function bloques(fontFor, stream) {
    if (!(stream instanceof PDFRawStream)) return [];
    // El límite de estos bloques se añade al del archivo de entrada.
    if (stream.getContentsSize()>262144) return [];
    const data = leer(stream);
    if (data.length>262144 || /[^\x09\x0a\x0d\x20-\x7e]/.test(data)) return [];
    const records = [];
    let state=0, font=null, size=0, color='', pos=null, first=0, explicit=false, matrix;
    for (const line of data.matchAll(/[^\r\n]+/g)) {
      const op=line[0].trim();
      if (!op) continue;
      if (state===0 && op==='q') {state=1; continue;}
      if (state===1 && op==='BT') {state=2; first=records.length; font=null; color=''; explicit=false; continue;}
      if (state===3 && op==='Q') {state=0; continue;}
      if (state!==2) return [];
      if (op==='ET' && !pos && records.length>first) {state=3;continue;}
      if (op==='0 Tc 0 Tw 100 Tz' || op==='24 TL' || op==='T*') continue;
      if (op==='0 Tr') {explicit=true;continue;}
      let m;
      if ((m=/^\/([A-Za-z0-9_+-]+) ([0-9.]+) Tf$/.exec(op))) {
        font=fontFor(m[1]); size=+m[2];
        if (!font || !(size>0 && size<=144)) return [];
      } else if (/^(?:[0-9.]+ ){3}rg$/.test(op)) color=op;
      else if ((m=/^1 0 0 1 (-?[\d.]+) (-?[\d.]+) Tm$/.exec(op)) && !pos) {
        pos=[+m[1],+m[2]];
        if (!pos.every(Number.isFinite)) return [];
        matrix={start:line.index+line[0].indexOf(op),op};
      } else if (/^(?:<(?:[a-f\d]{2})+> Tj|\[(?:\s*<(?:[a-f\d]{2})+>\s*)+\] TJ)$/i.test(op) && pos && font && color) {
        const raw=[...op.matchAll(/<([0-9a-f]+)>/gi)].map(m=>m[1]).join('');
        const text=font.decode(raw);
        if (text.includes('?') || /[\x00-\x1f\x7f-\x9f]/.test(text)) return [];
        const [x,y]=pos;
        const start=line.index+line[0].indexOf(op);
        records.push({font,size,color,x,y,text,raw,explicit,end:x+font.width(text,size),start,op,matrix});
        pos=null;
      } else return [];
    }
    return !state ? records : [];
  }
  const compacto = s => s.replace(/\s+/gu,'');
  const near = (x,y) => Math.abs(x-y)<0.055;
  const numerica = s => /^(?:\d{2}[-/.]\d{2}[-/.]\d{4}|\d{4}[-/.]\d{2}[-/.]\d{2})$/.test(s);

  // Solo modificar operandos completos cuya posición, texto y fuente coinciden
  // con los glifos ya aprobados. No se usa una sustitución global de bytes.
  function match(parts, glyphs, height) {
    let n=0;
    for (const p of parts) {
      let x=p.x;
      for (const c of p.text) {
        if (c.trim()) {
          const g=glyphs[n++];
          if (!g || g.char!==c || !near(g.origin[0],x) || !near(g.origin[1],height-p.y) ||
              !near(g.size,p.size) || normalizedFont(g.fontName)!==normalizedFont(p.font.base)) return false;
        }
        x+=p.font.width(c,p.size);
      }
    }
    return n===glyphs.length;
  }
  function number(run,parts,all) {
    if (!numerica(run.text) || !numerica(run.source) || run.text.length!==run.source.length ||
        parts.map(p=>p.text).join('')!==run.source || parts.some((p,j)=>j&&!near(p.x,parts[j-1].end))) return;
    const fallback=parts.find(p=>!p.font.cid)?.font;
    if (!fallback || !(runTypographyIsUniform(run) || mixedNumber47(run))) return;
    const expectedFonts541=[], pieces=new Map();
    let k=0,alternate541=false;
    for (const p of parts) {
      const text=run.text.slice(k,k+p.text.length); k+=text.length;
      if (!p.font.cid || p.text===text) {
        if (!near(p.font.width(text,p.size),p.end-p.x)) return;
        if (p.text!==text) pieces.set(p,[{...p,text,raw:hex(text)}]);
        expectedFonts541.push(...Array(text.length).fill(p.font.base));
        continue;
      }
      // Un operando puede incluir cifras de día, mes y año. Conservar cada CID
      // intacto y usar otra fuente solo en cifras sin código propio comprobado.
      const target=[];
      let x=p.x;
      for (const [i,c] of [...text].entries()) {
        if (!/\d/.test(c)) return;
        let code=c===p.text[i]?p.raw.slice(i*4,i*4+4):p.font.digits.get(c);
        let font=p.font;
        if (!code) {
          // Preferir un subconjunto de la misma tipografía usado en la página
          // con las mismas métricas y una asignación explícita para la cifra.
          const other=font.signature && all.find(t=>t.font.signature===font.signature && t.font.digits.get(c));
          font=other?other.font:fallback;
          code=font.digits?.get(c);
          alternate541=true;
        }
        const end=x+font.width(c,p.size);
        target.push({...p,x,end,text:c,font,raw:code||hex(c)});
        expectedFonts541.push(font.base);
        x=end;
      }
      if (!near(x,p.end)) return;
      pieces.set(p,target);
    }
    if (pieces.size) return {pieces,expectedFonts541,alternate541};
  }
  function written(run,parts,lines,height) {
    if (!byId('reflowDates541')?.checked || byId('ruleBlock').value!=='months' ||
        !(runTypographyIsUniform(run) || mixedNumber47(run))) return;
    const words=run.text.split(' '), a=parts[0];
    if (parts.length!==6 || words.length!==6 || !/^[A-Za-zÁÉÍÓÚáéíóú]+,$/.test(words[0]) ||
        words[2]!=='de' || words[4]!=='de' || !/^\d{4}$/.test(words[5]) ||
        !/^\d\d?$/.test(words[1]) || !reviewRuleDate(run.text,rvOrder())?.iso) return;
    const row=a.group.rows, first=row.indexOf(a);
    const tail=row.slice(first), suffix=tail.slice(parts.length);
    if (!suffix.length || parts.some((p,j)=>p!==tail[j]) ||
        tail.some((p,j)=>(p.font.cid ? p.text!==words[j] : p.font.key!==a.font.key) ||
          p.size!==a.size || p.color!==a.color || !near(p.y,a.y) ||
          (j && (p.x-tail[j-1].end<0.12*p.size || p.x-tail[j-1].end>0.9*p.size)))) return;
    // Hora vinculada y, opcionalmente, detalle delimitado de la misma línea.
    // No mover columnas ni una segunda fecha, ni unir contenido de otro flujo.
    const extra=suffix.map(p=>p.text).join(' ');
    if (!/^(?:[01]?\d|2[0-3]):[0-5]\d(?::[0-5]\d)?(?: \| .+)?$/.test(extra) ||
        extra.length>120 || reviewDateParser.tokens(plainDateText(extra),rvOrder()).length) return;
    const line=lines.find(l=>l.glyphs.includes(run.glyphs[0]) && l.glyphs.includes(run.glyphs.at(-1)));
    if (!line) return;
    const glyphs=visibleGlyphs([line]).filter(g=>g.origin[0]>=a.x-.05);
    if (!match(tail,glyphs,height)) return;
    const expectedFonts541=[];
    const space=a.font.width(' ',a.size);
    const ink=parts.reduce((n,p,j)=>n+p.font.width(words[j],p.size),0);
    if (ink<=parts.reduce((n,p)=>n+p.end-p.x,0)+.09) return;
    const inside=(run.width-ink)/(words.length-1);
    const gap=inside>=.2*a.size?Math.min(space,inside):space;
    let end=a.x,shift=0;
    const target=tail.map((p,j)=>{
      const text=words[j]??p.text;
      // Consumir primero los espacios excesivos dentro de la fecha. Si basta
      // con ello, la hora y el detalle conservan sus coordenadas originales.
      if (j===words.length) shift=Math.max(0,end+space-p.x);
      const x=j===0?a.x:j>=words.length?p.x+shift:end+Math.min(gap,p.x-tail[j-1].end);
      end=x+p.font.width(text,p.size);
      expectedFonts541.push(...Array(compacto(text).length).fill(p.font.base));
      return {...p,x,end,text,raw:text===p.text?p.raw:hex(text)};
    });
    if (shift>=120) return;
    if (!shift) return {target:target.slice(0,words.length),
      expanded:{...run,expectedFonts541:expectedFonts541.slice(0,compacto(run.text).length),reflow541:true}};
    const width=tail.at(-1).end-a.x;
    return {target,parts:tail,expanded:{...run,glyphs,width,advance:width,
      source:run.source+' '+extra,text:run.text+' '+extra,shift541:shift,reflow541:true,expectedFonts541,
      dateLabel541:{before:run.source,after:run.text}}};
  }
  function plan(pdfPage,page,lines,runs,mu) {
    const original=pdfPage.node.Contents(),height=pdfPage.getHeight();
    if (!(original instanceof PDFArray) || !runs.length || original.size()>512 ||
        !page.getTransform().every((x,i)=>near(x,[1,0,0,-1,0,height][i]))) return;
    const cache=new Map();
    const fontFor=key=>{
      if (!cache.has(key)) cache.set(key,fuente(pdfPage,key));
      return cache.get(key);
    };
    const groups=original.asArray().map(ref=>{
      const rows=bloques(fontFor,pdfPage.doc.context.lookup(ref)),group={rows};
      if (!Number.isInteger(ref.objectNumber)) throw Error('Se requiere un flujo indirecto.');
      group.id=ref.objectNumber;
      for (const p of rows) p.group=group;
      return group;
    });
    const all=groups.flatMap(g=>g.rows);
    const final=[];
    for (const r of runs) {
      if (r.outlined || !r.glyphs?.length || r.direction[0]<.999 || Math.abs(r.direction[1])>.001) return;
      const [x,y]=r.glyphs[0].origin, end=glyphBox(r.glyphs.at(-1).quad)[2];
      const parts=all.filter(p=>near(p.y,height-y) && p.x>=x-.05 && p.x<end-.05).sort((a,b)=>a.x-b.x);
      const a=parts[0];
      if (!a?.explicit || !match(parts,r.glyphs,height) || parts.some(p=>p.size!==a.size || p.color!==a.color) ||
          compacto(r.source).toLowerCase()!==compacto(parts.map(p=>p.text).join('')).toLowerCase()) return;
      const result=numerica(r.text)?number(r,parts,all):written(r,parts,lines,height);
      if (!result) return;
      const run=result.expanded||{...r,fixedPositions541:true,expectedFonts541:result.expectedFonts541,alternate541:result.alternate541};
      if (run.reflow541) {
        delete run.availableWidth;
        findDateClearance(page,lines,[run],mu);
        const required=result.target.at(-1).end-a.x;
        if (verifiedTextRoom(run)+.09<required ||
            hiddenTargetIssue(page,run.glyphs,mu)) return;
        run.required541=required;
      }
      if ((result.parts||parts).some(p=>p.selected)) return;
      for (const p of result.parts||parts) p.selected=true;
      // Mantener cada fragmento en su flujo y en el orden de pintura inicial.
      // Cambiar el orden puede alterar el suavizado de los vecinos.
      for (const [i,p] of (result.parts||parts).entries()) {
        p.emit=result.pieces?result.pieces.get(p):[result.target[i]];
        if (p.emit) p.group.dirty=true;
      }
      run.typography={expectedSize:a.size,originalFont:!run.alternate541,usedClearance:run.required541>run.width+.09,narrow:false};
      final.push(run);
    }
    return {runs:final,groups};
  }
  async function prepare(state,bytes,index,page,lines,runs,mu) {
    if (!runs.length || runs.some(r=>!dateLike45(r.source)||!dateLike45(r.text))) return;
    try {
      if (!await preflightFont49(state,bytes)) return;
      return plan(state.fontPages[index],page,lines,runs,mu);
    } catch {return null;} // Fuera del subconjunto compatible se usa el motor general.
  }
  function textOperator(p) {
    if (p.emit.every(r=>r.font===p.font)) {
      const data=p.emit.map(r=>r.raw).join('');
      if (data.length!==p.raw.length) return '<'+data+'> Tj';
      let i=0;
      return p.op.replace(/<([0-9a-f]+)>/gi,(_,raw)=>{
        const value=data.slice(i,i+raw.length);
        i+=raw.length;
        return '<'+value+'>';
      });
    }
    // Los anchos se comprobaron en number(). Restaurar la fuente para el
    // operando siguiente incluso cuando solo falta la última cifra.
    const tf=font=>'/'+font.key+' '+nfmt(p.size)+' Tf';
    return p.emit.map(r=>tf(r.font)+' <'+r.raw+'> Tj').concat(tf(p.font)).join('\n');
  }
  function contenido(group,stream) {
    const input=stream.readStream();
    try {
      const data=new TextDecoder('latin1').decode(input.asUint8Array());
      const chunks=[];
      let cursor=0;
      const patch=({start,op},value)=>{
        if (cursor>start || !data.startsWith(op,start)) throw Error('El operando ya no coincide con la entrada.');
        chunks.push(data.slice(cursor,start),value);
        cursor=start+op.length;
      };
      for (const p of group.rows) {
        if (!p.emit) continue;
        const x=p.emit[0].x;
        if (x!==p.x) patch(p.matrix,'1 0 0 1 '+nfmt(x)+' '+nfmt(p.y)+' Tm');
        if (p.emit.length!==1 || p.emit[0].text!==p.text) patch(p,textOperator(p));
      }
      chunks.push(data.slice(cursor));
      return new TextEncoder().encode(chunks.join(''));
    } finally {input.destroy();}
  }
  function apply(doc,page,plan) {
    const refs=new Set(), hold=x=>(refs.add(x),x);
    try {
      const obj=hold(page.getObject()),old=hold(obj.get('Contents'));
      if (!old.isArray() || old.length!==plan.groups.length) throw Error('El contenido ya no corresponde al plan.');
      const next=[];
      for (const [i,g] of plan.groups.entries()) {
        const oldStream=hold(old.get(i));
        if(oldStream.asIndirect()!==g.id) throw Error('El orden de los flujos ha cambiado.');
        if (!g.dirty) {next.push(oldStream);continue;}
        next.push(hold(doc.addStream(contenido(g,oldStream))));
      }
      obj.put('Contents',next);
    } finally {refs.forEach(r=>r.destroy());}
  }
  return Object.freeze({prepare,apply});
})();
