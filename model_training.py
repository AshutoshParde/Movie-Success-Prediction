import pandas as pd, numpy as np, pickle, warnings, math
from sklearn.model_selection import train_test_split, cross_val_score, StratifiedKFold
from sklearn.preprocessing import LabelEncoder, StandardScaler
from sklearn.ensemble import RandomForestClassifier, GradientBoostingClassifier
from sklearn.metrics import accuracy_score
warnings.filterwarnings('ignore')

print("="*55)
print("  MOVIE SUCCESS PREDICTION — TRAINING")
print("="*55)

df = pd.read_csv('../dataset/movies.csv')
print(f"Dataset: {df.shape[0]} rows")

# Clean
for c in ['IMDb_Rating','Meta_Score','Votes','Budget','Gross_Revenue','Runtime']:
    df[c] = pd.to_numeric(df[c], errors='coerce')
    df[c].fillna(df[c].median(), inplace=True)
for c in ['Genre','Director','Cast']: df[c].fillna('Unknown', inplace=True)
df.dropna(subset=['Success'], inplace=True)
print(f"After clean: {df.shape[0]} | {df['Success'].value_counts().to_dict()}")

# Currency normalise
INR=1_000_000_000
df['Budget_USD']  = np.where(df['Budget']>INR, df['Budget']/83, df['Budget'])
df['Revenue_USD'] = np.where(df['Gross_Revenue']>INR, df['Gross_Revenue']/83, df['Gross_Revenue'])
df['Log_Budget']  = np.log1p(df['Budget_USD'])
df['Log_Votes']   = np.log1p(df['Votes'])
df['Quality']     = (df['IMDb_Rating']/10)*0.55 + (df['Meta_Score']/100)*0.45
df['Budget_Tier'] = pd.qcut(df['Budget_USD'],q=4,labels=[1,2,3,4],duplicates='drop').astype(int)
df['Vote_Rank']   = pd.qcut(df['Votes'],q=5,labels=[1,2,3,4,5],duplicates='drop').astype(int)

def season(m):
    if m in [12,1,2]: return 'Winter'
    if m in [3,4,5]:  return 'Spring'
    if m in [6,7,8]:  return 'Summer'
    return 'Fall'
df['Season'] = df['Release_Month'].apply(season)

# K-fold target encode Director & Actor
GLOBAL_HIT=(df['Success']=='Hit').mean(); K=8
def kfold_enc(df_in,col):
    enc=pd.Series(index=df_in.index,dtype=float)
    skf=StratifiedKFold(n_splits=5,shuffle=True,random_state=42)
    for tr,val in skf.split(df_in,df_in['Success']):
        tr_df=df_in.iloc[tr]; gm=(tr_df['Success']=='Hit').mean()
        st=tr_df.groupby(col)['Success'].agg(n='count',h=lambda x:(x=='Hit').sum())
        st['e']=(st['h']+K*gm)/(st['n']+K)
        for i in val: enc.iloc[i]=st['e'].get(df_in.iloc[i][col],gm)
    return enc

df['Dir_Enc']  = kfold_enc(df,'Director')
df['Cast_Enc'] = kfold_enc(df,'Cast')

# Global maps for inference
ds=df.groupby('Director')['Success'].agg(n='count',h=lambda x:(x=='Hit').sum())
cs=df.groupby('Cast')['Success'].agg(n='count',h=lambda x:(x=='Hit').sum())
dir_map  =((ds['h']+K*GLOBAL_HIT)/(ds['n']+K)).to_dict()
cast_map =((cs['h']+K*GLOBAL_HIT)/(cs['n']+K)).to_dict()
dir_cnt  =df['Director'].value_counts().to_dict()

encoders={}
le_g=LabelEncoder(); df['Genre_Enc']=le_g.fit_transform(df['Genre']); encoders['Genre']=le_g
le_s=LabelEncoder(); df['Season_Enc']=le_s.fit_transform(df['Season']); encoders['Release_Season']=le_s
le_t=LabelEncoder(); df['Label']=le_t.fit_transform(df['Success']); encoders['Success']=le_t
encoders.update({'director_hitrate_map':dir_map,'cast_hitrate_map':cast_map,
                 'director_count_map':dir_cnt,'global_hit_mean':GLOBAL_HIT,
                 'all_directors':sorted(df['Director'].unique().tolist()),
                 'all_actors':sorted(df['Cast'].unique().tolist())})

features=['Genre_Enc','Dir_Enc','Cast_Enc','Log_Budget','Budget_Tier',
          'Runtime','IMDb_Rating','Meta_Score','Quality','Votes','Vote_Rank','Season_Enc','Release_Month']
encoders['features']=features

X=df[features].values.astype(float); y=df['Label'].values
scaler=StandardScaler(); X_sc=scaler.fit_transform(X); encoders['scaler']=scaler
X_tr,X_te,y_tr,y_te=train_test_split(X_sc,y,test_size=0.2,random_state=42,stratify=y)

models={'Random Forest':RandomForestClassifier(n_estimators=400,max_depth=None,min_samples_leaf=1,random_state=42,n_jobs=-1,class_weight='balanced'),
        'Gradient Boosting':GradientBoostingClassifier(n_estimators=300,max_depth=5,learning_rate=0.07,subsample=0.8,random_state=42)}
best_m,best_acc,best_cv,best_name=None,0,0,''
print(f"\n  {'Model':<22} {'Test':>7} {'CV':>7}")
for name,m in models.items():
    m.fit(X_tr,y_tr)
    acc=accuracy_score(y_te,m.predict(X_te))
    cv=cross_val_score(m,X_sc,y,cv=5).mean()
    print(f"  {name:<22} {acc*100:>6.1f}% {cv*100:>6.1f}%")
    if cv>best_cv: best_m,best_acc,best_cv,best_name=m,acc,cv,name
print(f"\n  Best: {best_name} | Test:{best_acc*100:.1f}% CV:{best_cv*100:.1f}%")
print(f"  Features ({len(features)}): {features}")

with open('movie_success_model.pkl','wb') as f: pickle.dump(best_m,f)
with open('encoders.pkl','wb') as f:           pickle.dump(encoders,f)
print("  Saved pkl files")
print("="*55)
