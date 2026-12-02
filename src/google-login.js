export function mountGoogleLogin({account, notify}) {
  const $=id=>document.getElementById(id);
  const button=$('google-login');
  button.hidden=!account.state().configured;
  button.onclick=async()=>{
    if(button.disabled)return;
    button.disabled=true;
    $('login-result').textContent='Opening Google sign-in…';
    try {
      const redirect=new URL(window.location.href);
      redirect.hash='';
      for(const key of ['code','error','error_description','error_code','account'])redirect.searchParams.delete(key);
      redirect.searchParams.set('oauth','google');
      window.location.assign(await account.googleSignInUrl(redirect.href));
    } catch(error) {
      $('login-result').textContent=error.message;
      button.disabled=false;
    }
  };
  async function completeReturn(){
    if(!window.location?.href)return false;
    const url=new URL(window.location.href);
    if(url.searchParams.get('oauth')!=='google')return false;
    const fragment=new URLSearchParams(url.hash.slice(1));
    const code=url.searchParams.get('code');
    const failed=url.searchParams.has('error')||fragment.has('error');
    for(const key of ['oauth','code','error','error_description','error_code'])url.searchParams.delete(key);
    url.hash='';
    window.history.replaceState(null,'',url.pathname+url.search);
    $('login-open').onclick();
    button.disabled=true;$('login-submit').disabled=true;
    $('login-result').textContent='Completing Google sign-in…';
    try {
      if(failed){account.cancelGoogleSignIn();throw new Error('Google sign-in was cancelled or declined. Try again or use email and password.');}
      await account.completeGoogleSignIn(code);
      $('login-dialog').close();notify('Signed in with Google.');
      return true;
    } catch(error){$('login-result').textContent=error.message;return false;}
    finally{button.disabled=false;$('login-submit').disabled=false;}
  }
  return {completeReturn};
}
