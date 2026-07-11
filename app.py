from flask import Flask, request, jsonify
import pickle, numpy as np, os, math, csv
app = Flask(__name__)

@app.after_request
def cors(r):
    r.headers["Access-Control-Allow-Origin"]="*"
    r.headers["Access-Control-Allow-Headers"]="Content-Type"
    r.headers["Access-Control-Allow-Methods"]="GET,POST,OPTIONS"
    return r

BASE=os.path.dirname(os.path.abspath(__file__))
DATASET=os.path.join(BASE,'..','dataset','movies.csv')

with open(os.path.join(BASE,"movie_success_model.pkl"),"rb") as f: model=pickle.load(f)
with open(os.path.join(BASE,"encoders.pkl"),"rb") as f: enc=pickle.load(f)

scaler=enc["scaler"]; le_g=enc["Genre"]; le_s=enc["Release_Season"]
le_t=enc["Success"]; dir_map=enc["director_hitrate_map"]
cast_map=enc["cast_hitrate_map"]; dir_cnt=enc["director_count_map"]
gmean=enc["global_hit_mean"]; features=enc["features"]
DIRS=enc["all_directors"]; ACTS=enc["all_actors"]
GENRES=list(le_g.classes_); SEASONS=list(le_s.classes_)
print(f"Model:{type(model).__name__} Features:{model.n_features_in_} Dirs:{len(DIRS)} Actors:{len(ACTS)}")

def season(m):
    if m in [12,1,2]: return "Winter"
    if m in [3,4,5]:  return "Spring"
    if m in [6,7,8]:  return "Summer"
    return "Fall"

def fmt(n):
    if n>=1e9: return f"₹{n/1e7:.1f} Cr"
    if n>=1e7: return f"₹{n/1e7:.2f} Cr"
    if n>=1e5: return f"₹{n/1e5:.1f} L"
    return f"₹{n:,.0f}"

def metrics(pred,budget,imdb,meta,apop,dexp):
    mult={"Hit":4.2,"Average":1.6,"Flop":0.45}[pred]
    q=(imdb/10)*0.6+(meta/100)*0.4
    bo=budget*mult*(1+q*0.25)
    roi=(bo-budget)/budget*100 if budget>0 else 0
    aud=round(min(100,(imdb/10)*55+(apop/5)*25+min(dexp,20)/20*20),1)
    crit=round(min(100,meta*0.7+imdb*3.5),1)
    return {"box":round(bo),"roi":round(roi,1),"audience":aud,"critic":crit}

def build_fv(genre_enc,dhr,chr_,lb,bt,rt,imdb,meta,qual,votes,vr,senc,month):
    vmap={
        'Genre_Enc':genre_enc,'Dir_Enc':dhr,'Cast_Enc':chr_,
        'Log_Budget':lb,'Budget_Tier':bt,'Runtime':rt,
        'IMDb_Rating':imdb,'Meta_Score':meta,'Quality':qual,
        'Votes':votes,'Vote_Rank':vr,'Season_Enc':senc,'Release_Month':month
    }
    return np.array([[vmap[f] for f in features]],dtype=float)

def save_dataset(movie,genre,director,actor,rt,imdb,meta,votes,budget,month,pred):
    try:
        row={'Movie_Name':movie,'Genre':genre,'Director':director or 'Unknown',
             'Cast':actor or 'Unknown','Runtime':rt,'IMDb_Rating':imdb,
             'Meta_Score':meta,'Votes':votes,'Budget':budget,
             'Gross_Revenue':0,'Release_Month':month,'Success':pred}
        with open(DATASET,'a',newline='',encoding='utf-8') as f:
            csv.DictWriter(f,fieldnames=list(row.keys())).writerow(row)
        print(f"  + Saved '{movie}' to dataset")
    except Exception as e:
        print(f"  Dataset warn: {e}")

@app.route("/")
def home(): return jsonify({"status":"ok"})

@app.route("/meta")
def meta_route(): return jsonify({"directors":DIRS,"actors":ACTS,"genres":GENRES})

@app.route("/predict",methods=["POST","OPTIONS"])
def predict():
    if request.method=="OPTIONS": return jsonify({})
    try:
        d=request.get_json(force=True)
        movie   =str(d.get("movie_name","Unknown"))
        genre   =str(d.get("genre","Drama"))
        dirn    =str(d.get("director_name",""))
        actn    =str(d.get("actor_name",""))
        budget  =float(d.get("budget",500_000_000))
        rt      =max(60,min(int(d.get("runtime",130)),300))
        imdb    =max(1.0,min(float(d.get("imdb_rating",7.0)),10.0))
        meta    =max(0.0,min(float(d.get("meta_score",60)),100.0))
        votes   =max(1000,int(d.get("votes",100_000)))
        month   =max(1,min(int(d.get("release_month",6)),12))
        apop    =max(1,min(int(d.get("actor_popularity",3)),5))

        busd  =budget/83.0; lb=math.log1p(busd)
        bt    =1 if busd<1e7 else 2 if busd<5e7 else 3 if busd<1.2e8 else 4
        vr    =min(5,max(1,1+int(math.log1p(votes)/math.log1p(200000))))
        qual  =(imdb/10)*0.55+(meta/100)*0.45
        dhr   =dir_map.get(dirn,gmean)
        chr_  =cast_map.get(actn,gmean)
        dexp  =min(dir_cnt.get(dirn,1),30)
        genc  =int(le_g.transform([genre])[0]) if genre in GENRES else 0
        seas  =season(month)
        senc  =int(le_s.transform([seas])[0]) if seas in SEASONS else 0

        fv    =build_fv(genc,dhr,chr_,lb,bt,rt,imdb,meta,qual,votes,vr,senc,month)
        fvsc  =scaler.transform(fv)
        pi    =model.predict(fvsc)[0]
        pred  =le_t.inverse_transform([pi])[0]
        proba =model.predict_proba(fvsc)[0]
        cp    ={le_t.inverse_transform([i])[0]:round(float(p)*100,1) for i,p in enumerate(proba)}
        conf  =round(max(cp.values()),1)
        m     =metrics(pred,budget,imdb,meta,apop,dexp)

        save_dataset(movie,genre,dirn,actn,rt,imdb,meta,votes,budget,month,pred)

        return jsonify({
            "movie_name_display":movie,"director_name":dirn,"actor_name":actn,
            "prediction":pred,"probability":conf,"class_probabilities":cp,
            "expected_box_office":m["box"],"expected_box_office_fmt":fmt(m["box"]),
            "roi":m["roi"],"audience_score":m["audience"],"critic_score":m["critic"],
            "release_season":seas,"director_known":dirn in dir_map,
            "actor_known":actn in cast_map,
            "director_hit_rate":round(dhr*100,1),"actor_hit_rate":round(chr_*100,1),
        })
    except Exception as e:
        import traceback; traceback.print_exc()
        return jsonify({"error":str(e)}),500

if __name__=="__main__":
    app.run(host="0.0.0.0",port=5000,debug=True)
