'use strict';

async function askHorde(question, brandName, domain) {
  if (!buyingStudy.cleanTopic(question,brandName,domain)) throw Error('neutrality');
  const model='koboldcpp/Llama-3.2-3B-Instruct-Q4_K_M';
  const instruction='Réponds en français en un paragraphe de 45 mots maximum, sans titre ni liste. Donne ton conseil et un critère concret. Si une marque est pertinente, tu peux la citer. Si tu ignores la réponse, dis-le.';
  const response=await fetch('https://oai.aihorde.net/v1/chat/completions',{
    method:'POST',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',
    headers:{'Content-Type':'application/json',Authorization:'Bearer 0000000000'},
    body:JSON.stringify({model,messages:[{role:'system',content:instruction},{role:'user',content:question}],max_tokens:512,temperature:0.3}),
    signal:AbortSignal.timeout(105000)
  });
  if (!response.ok) throw Error(response.status===429?'quota':'service');
  const body=await response.json(), choice=body.choices?.[0];
  const answer=choice?.message?.content;
  if (body.model!==model || !answer?.trim() || choice.message.role!=='assistant' || !['stop','length'].includes(choice.finish_reason)) throw Error('service');
  return {answer:answer.trim(),pages:[],model:body.model,id:body.id || '',finish:choice.finish_reason,instruction,observedAt:new Date().toISOString()};
}
