// Recebe a notificação do Nubank enviada pelo celular (MacroDroid/Tasker) e a coloca na
// "caixa de entrada" do CatchUp no Firebase. NÃO grava nos lançamentos: o app só mostra
// o item e a Andressa confirma a categoria.
//
// Segurança: o item só é aceito pelo Firebase se o token (guardado nas regras do Firebase da
// Andressa e no app dela) bater. Nenhum segredo fica neste arquivo.
const PROJECT_ID = 'catchup-81522';
const API_KEY = 'AIzaSyD5pcjxEqCoAIXtucNOFVOb7LjosIKYhuE'; // chave pública do app web (não é segredo)

function lerCorpo(req){
  const b = req.body;
  if(b == null) return '';
  if(Buffer.isBuffer(b)) return b.toString('utf8');
  if(typeof b === 'string') return b;
  if(typeof b === 'object'){
    // JSON ou formulário: aceita {titulo,texto} ou junta os valores
    if(b.titulo != null || b.texto != null) return String(b.titulo || '') + '\n' + String(b.texto || '');
    return Object.keys(b).map(k => String(b[k])).join('\n');
  }
  return String(b);
}

module.exports = async function handler(req, res){
  res.setHeader('Cache-Control', 'no-store');
  if(req.method === 'OPTIONS'){ res.statusCode = 204; return res.end(); }
  const send = (code, obj) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(obj)); };
  if(req.method !== 'POST') return send(405, {ok:false, erro:'Use POST'});

  const q = req.query || {};
  const uid = String(q.uid || ''), token = String(q.t || '');
  if(!/^[A-Za-z0-9]{10,64}$/.test(uid)) return send(400, {ok:false, erro:'uid inválido'});
  if(!/^[A-Za-z0-9]{16,64}$/.test(token)) return send(400, {ok:false, erro:'token inválido'});

  // 1ª linha = título da notificação, o resto = texto. Se vier uma linha só, é o texto.
  const bruto = lerCorpo(req).replace(/\r/g, '').trim().slice(0, 700);
  if(!bruto) return send(400, {ok:false, erro:'corpo vazio'});
  const linhas = bruto.split('\n');
  const titulo = linhas.length > 1 ? linhas[0].trim().slice(0, 120) : '';
  const texto = (linhas.length > 1 ? linhas.slice(1).join(' ') : linhas[0]).replace(/\s+/g, ' ').trim().slice(0, 500);

  const fields = {
    titulo: {stringValue: titulo},
    texto: {stringValue: texto},
    token: {stringValue: token},
    origem: {stringValue: 'nubank'},
    ts: {stringValue: new Date().toISOString()}
  };
  if(String(q.teste || '') === '1') fields.teste = {booleanValue: true};

  const url = 'https://firestore.googleapis.com/v1/projects/' + PROJECT_ID + '/databases/(default)/documents/users/' + uid + '/inbox?key=' + API_KEY;
  try{
    const r = await fetch(url, {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({fields})});
    if(!r.ok){
      let detalhe = '';
      try{ const j = await r.json(); detalhe = (j && j.error && j.error.message) || ''; }catch(e){}
      return send(502, {ok:false, erro:'O Firebase recusou o item (' + r.status + '). Confira a regra de segurança.', detalhe});
    }
    return send(200, {ok:true});
  }catch(e){
    return send(500, {ok:false, erro:'Falha ao falar com o Firebase', detalhe:String(e && e.message || e)});
  }
};
